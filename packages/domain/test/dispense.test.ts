import assert from "node:assert/strict";
import { test } from "node:test";
import { commitmentAt, LotMerkleTree, newPatientSecret, newPermit } from "@lotus/zk";
import type { DispenseReceipt, Leaf, Lot, Permit, RootRecord } from "../src/index.ts";
import { FIELD } from "../src/crypto.ts";
import { DAY, stockedPharmacy, World } from "./support/world.ts";

test("a permit can be filled in parts until its balance runs out", async () => {
  const world = await World.create();
  const { pharmacy, prescriber, lot } = await stockedPharmacy(world);
  const issued = await world.issuePermit(prescriber, "30");
  assert.equal(issued.permit.boundOrgId, null);

  const first = await world.dispense(pharmacy, lot.id, issued, "10");
  assert.equal(first.quantity, "10");
  let permit = await world.entity<Permit>(`permit:${issued.permit.id}`);
  assert.equal(permit?.balance, "20");
  assert.equal(permit?.boundOrgId, pharmacy.organization.id, "the first fill binds the permit");

  await world.dispense(pharmacy, lot.id, issued, "20");
  permit = await world.entity<Permit>(`permit:${issued.permit.id}`);
  assert.equal(permit?.balance, "0");
  await assert.rejects(world.dispense(pharmacy, lot.id, issued, "1"), {
    code: "PERMIT_EXHAUSTED",
  });

  const stock = await world.stock(lot.id, pharmacy);
  assert.equal(stock?.available, "170");
  assert.equal(stock?.dispensed, "30");
  const stored = await world.entity<Lot>(`lot:${lot.id}`);
  assert.equal(stored?.dispensedUnits, "30");
  assert.equal(stored?.dispenseRecords, 2);
});

test("a fill needs the patient's credential, the right product and a fresh commitment", async () => {
  const world = await World.create();
  const { maker, pharmacy, prescriber, lot } = await stockedPharmacy(world);
  const issued = await world.issuePermit(prescriber, "30");
  const forged = { ...issued, permitSecret: newPermit().permitSecret };
  await assert.rejects(world.dispense(pharmacy, lot.id, forged, "1"), {
    code: "INVALID_CREDENTIAL",
  });
  const otherProduct = await world.issuePermit(prescriber, "5", "0071-0155");
  await assert.rejects(world.dispense(pharmacy, lot.id, otherProduct, "1"), {
    code: "WRONG_PRODUCT",
  });
  await assert.rejects(world.dispense(pharmacy, lot.id, issued, "31"), {
    code: "PERMIT_EXHAUSTED",
  });
  for (const bad of [0n, FIELD]) {
    await assert.rejects(world.dispense(pharmacy, lot.id, issued, "1", bad), {
      code: "INVALID_COMMITMENT",
    });
  }
  const commitment = commitmentAt(newPatientSecret(), 0);
  await world.dispense(pharmacy, lot.id, issued, "1", commitment);
  await assert.rejects(world.dispense(pharmacy, lot.id, issued, "1", commitment), {
    code: "COMMITMENT_REUSED",
    status: 409,
  });
  await assert.rejects(world.dispense(maker, lot.id, issued, "1"), { code: "FORBIDDEN" });
});

test("a pharmacy dispenses only lots it accepted, within stock closure", async () => {
  const world = await World.create();
  const { maker, distributor, pharmacy, prescriber, lot } = await stockedPharmacy(world, "10");
  const issued = await world.issuePermit(prescriber, "50");
  const unreceived = await world.registerLot(maker, { lotNumber: "AMX-2402" });
  await world.ship(maker, pharmacy, unreceived.id, "10");
  await assert.rejects(world.dispense(pharmacy, unreceived.id, issued, "1"), {
    code: "LOT_NOT_RECEIVED",
  });
  await assert.rejects(world.dispense(pharmacy, lot.id, issued, "11"), {
    code: "INSUFFICIENT_STOCK",
  });
  await world.dispense(pharmacy, lot.id, issued, "10");
  assert.equal((await world.stock(lot.id, distributor))?.available, "490");
});

test("a permit bound to one pharmacy moves only with the patient's credential", async () => {
  const world = await World.create();
  const { maker, distributor, pharmacy, prescriber, lot } = await stockedPharmacy(world);
  const second = await world.member("pharmacy", "Hillside Pharmacy", 3);
  await world.deliver(distributor, second, lot.id, "50");
  const issued = await world.issuePermit(prescriber, "20");
  await world.dispense(pharmacy, lot.id, issued, "5");
  await assert.rejects(world.dispense(second, lot.id, issued, "5"), { code: "PHARMACY_BINDING" });

  const transfer = (
    actor = pharmacy,
    permitSecret = issued.permitSecret,
    toOrgId = second.organization.id,
  ) =>
    world.run(actor.actor, "transferPermit", { permitId: issued.permit.id, permitSecret, toOrgId });
  await assert.rejects(transfer(second), { code: "FORBIDDEN", status: 403 });
  await assert.rejects(transfer(pharmacy, newPermit().permitSecret), {
    code: "INVALID_CREDENTIAL",
  });
  await assert.rejects(transfer(pharmacy, issued.permitSecret, maker.organization.id), {
    code: "INVALID_RECIPIENT",
  });
  await transfer();
  await world.dispense(second, lot.id, issued, "5");
  assert.equal((await world.entity<Permit>(`permit:${issued.permit.id}`))?.balance, "10");
});

test("permits must expire in the future and carry a valid holder commitment", async () => {
  const world = await World.create();
  const { pharmacy, prescriber, lot } = await stockedPharmacy(world);
  const { holderCommit } = newPermit();
  const issue = (payload: Record<string, unknown>) =>
    world.run<{ permit: Permit }>(prescriber.actor, "issuePermit", {
      code: "0093-4155",
      quantity: "5",
      expiry: world.clock + DAY,
      holderCommit,
      ...payload,
    });
  await assert.rejects(issue({ expiry: world.clock }), { code: "PERMIT_EXPIRED" });
  await assert.rejects(issue({ holderCommit: "0x1234" }), { code: "INVALID_COMMITMENT" });
  const { permit } = await issue({ holderCommit: holderCommit.toUpperCase().replace("0X", "0x") });
  assert.equal(permit.holderCommit, holderCommit.toLowerCase());

  const issued = await world.issuePermit(prescriber, "5");
  world.clock += 31 * DAY;
  await assert.rejects(world.dispense(pharmacy, lot.id, issued, "1"), { code: "PERMIT_EXPIRED" });
});

test("a failing batch item rolls back every fill in the batch", async () => {
  const world = await World.create();
  const { pharmacy, prescriber, lot } = await stockedPharmacy(world);
  const issued = await world.issuePermit(prescriber, "10");
  const fill = (quantity: string) => ({
    lotId: lot.id,
    permitId: issued.permit.id,
    permitSecret: issued.permitSecret,
    quantity,
    commitment: commitmentAt(newPatientSecret(), 0).toString(),
  });
  const before = world.repo.dump();
  const writes = world.repo.writes;
  await assert.rejects(
    world.run(pharmacy.actor, "dispenseBatch", { items: [fill("6"), fill("6")] }),
    {
      code: "PERMIT_EXHAUSTED",
      message: "Item 2: Quantity exceeds the prescription balance.",
    },
  );
  assert.equal(world.repo.dump(), before, "the first fill's writes were discarded");
  assert.equal(world.repo.writes, writes);

  await assert.rejects(world.run(pharmacy.actor, "dispenseBatch", { items: [] }), {
    code: "INVALID_BATCH",
  });
  await assert.rejects(
    world.run(pharmacy.actor, "dispenseBatch", {
      items: Array.from({ length: 51 }, () => fill("1")),
    }),
    { code: "INVALID_BATCH" },
  );

  const { receipts, requestId } = await world.run<{ receipts: DispenseReceipt[] }>(
    pharmacy.actor,
    "dispenseBatch",
    { items: [fill("4"), fill("6")] },
  );
  assert.deepEqual(
    receipts.map((receipt) => [receipt.id, receipt.leafIndex]),
    [
      [`${requestId}_0`, 0],
      [`${requestId}_1`, 1],
    ],
  );
  assert.equal((await world.entity<Permit>(`permit:${issued.permit.id}`))?.balance, "0");
});

test("a recall blocks every further dispense of the lot", async () => {
  const world = await World.create();
  const { pharmacy, prescriber, regulator, lot } = await stockedPharmacy(world);
  const issued = await world.issuePermit(prescriber, "10");
  await world.dispense(pharmacy, lot.id, issued, "2");
  const recall = await world.recall(regulator, lot.id);
  assert.equal(recall.cutoffRecords, 1);
  assert.equal((await world.entity<Lot>(`lot:${lot.id}`))?.recallId, recall.id);

  await assert.rejects(world.dispense(pharmacy, lot.id, issued, "2"), {
    code: "LOT_RECALLED",
    message: "This lot has been recalled. Dispensing is blocked.",
  });
  await assert.rejects(world.recall(regulator, lot.id), { code: "ALREADY_RECALLED", status: 409 });
  await assert.rejects(world.recall(pharmacy, lot.id), { code: "FORBIDDEN" });
  await assert.rejects(
    world.run(regulator.actor, "recall", {
      lotId: "0xmissing",
      classification: 1,
      reason: "r",
      instructions: "i",
    }),
    { code: "LOT_NOT_FOUND", status: 404 },
  );
});

test("each fill appends its commitment to the lot tree and records the new root", async () => {
  const world = await World.create();
  const { pharmacy, prescriber, lot } = await stockedPharmacy(world);
  const issued = await world.issuePermit(prescriber, "50");
  const commitments = Array.from({ length: 5 }, (_, i) => commitmentAt(newPatientSecret(), i));
  const tree = new LotMerkleTree();
  for (const [index, commitment] of commitments.entries()) {
    const receipt = await world.dispense(pharmacy, lot.id, issued, "1", commitment);
    tree.insert(commitment);
    assert.equal(receipt.leafIndex, index);
    assert.equal(receipt.segment, 0);
    assert.equal(receipt.root, tree.root.toString());
    assert.equal(receipt.region, pharmacy.organization.region);
    assert.deepEqual(await world.entity<RootRecord>(`root:${lot.id}:0:${receipt.root}`), {
      at: world.clock,
      size: index + 1,
    });
    assert.deepEqual(
      await world.entity<Leaf>(`leaf:${lot.id}:0:${String(index).padStart(6, "0")}`),
      { lotId: lot.id, commitment: commitment.toString(), leafIndex: index, segment: 0 },
    );
    assert.deepEqual(await world.entity(`used:${commitment}`), { receiptId: receipt.id });
  }
});
