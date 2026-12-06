// Two-phase accumulation: fills never share a key, the relay seals them into the lot's tree, and
// a proof needs a root that covers enough fills (the anonymity floor).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { commitmentAt, LotMerkleTree, newPatientSecret, proveMembership } from "@lotus/zk";
import { artifacts } from "@lotus/zk/artifacts";
import * as snarkjs from "snarkjs";
import { signal, topic } from "../src/crypto.ts";
import {
  execute,
  publicFeed,
  snapshot,
  type Leaf,
  type Lot,
  type RootRecord,
  type TreeSegment,
} from "../src/index.ts";
import { NETWORK, OPERATOR, RELAY, stockedPharmacy, World, type Member } from "./support/world.ts";

after(async () => {
  await (globalThis as { curve_bn128?: { terminate(): Promise<void> } }).curve_bn128?.terminate();
});

const feedOptions = { network: NETWORK, checkedAt: 1, anonymityFloor: 5 };

/** Runs one fill against a store that records every key it reads and writes. */
async function tracedFill(world: World, pharmacy: Member, lotId: string, prescriber: Member) {
  const issued = await world.issuePermit(prescriber, "10");
  const reads = new Set<string>();
  const writes = new Set<string>();
  const store = {
    get: (key: string) => (reads.add(key), world.repo.get(key)),
    put: (key: string, value: unknown) => (writes.add(key), world.repo.put(key, value)),
    delete: (key: string) => (writes.add(key), world.repo.delete(key)),
  };
  const payload = {
    lotId,
    permitId: issued.permit.id,
    permitSecret: issued.permitSecret,
    quantity: "1",
    commitment: commitmentAt(newPatientSecret(), 0).toString(),
  };
  await execute(store, pharmacy.actor, "dispense", payload, world.nextRequestId(), world.options());
  return { reads, writes };
}

test("fills at two pharmacies share no key, so they can't conflict on one lot", async () => {
  const world = await World.create();
  const { distributor, pharmacy, prescriber, lot } = await stockedPharmacy(world);
  const second = await world.member("pharmacy", "Second Pharmacy");
  await world.deliver(distributor, second, lot.id, "10");

  const before = await world.entity<Lot>(`lot:${lot.id}`);
  const one = await tracedFill(world, pharmacy, lot.id, prescriber);
  const two = await tracedFill(world, second, lot.id, prescriber);

  // Fabric rejects a transaction only if another one wrote a key it read or wrote.
  const clashes = [...one.writes].filter((key) => two.writes.has(key) || two.reads.has(key));
  assert.deepEqual(clashes, []);
  assert.deepEqual(await world.entity<Lot>(`lot:${lot.id}`), before, "the lot record is untouched");
  assert.ok(![...one.writes].some((key) => key.startsWith("tree:") || key.startsWith("root:")));
});

test("a seal folds pending fills into the tree in commitment order", async () => {
  const world = await World.create();
  const { pharmacy, prescriber, lot } = await stockedPharmacy(world);
  const issued = await world.issuePermit(prescriber, "50");
  const commitments = Array.from({ length: 5 }, () => commitmentAt(newPatientSecret(), 0));
  for (const commitment of commitments)
    await world.dispense(pharmacy, lot.id, issued, "1", commitment);

  const waiting = await publicFeed(world.repo, feedOptions);
  assert.equal(waiting.pending.length, 5);
  assert.equal(waiting.leaves.length, 0);

  const root = await world.seal(lot.id);
  const sorted = [...commitments].sort((a, b) => (a < b ? -1 : 1));
  const tree = new LotMerkleTree();
  for (const commitment of sorted) tree.insert(commitment);
  assert.equal(root, tree.root.toString(), "patients recompute the root from public leaves");
  assert.deepEqual(await world.entity<RootRecord>(`root:${lot.id}:0:${root}`), {
    at: world.clock,
    size: 5,
  });
  for (const [index, commitment] of sorted.entries())
    assert.deepEqual(
      await world.entity<Leaf>(`leaf:${lot.id}:0:${String(index).padStart(6, "0")}`),
      { lotId: lot.id, commitment: commitment.toString(), leafIndex: index, segment: 0 },
    );

  const sealed = await publicFeed(world.repo, feedOptions);
  assert.equal(sealed.pending.length, 0);
  assert.equal(sealed.leaves.length, 5);
});

test("the order fills arrive in doesn't change the tree", async () => {
  const commitments = Array.from({ length: 4 }, () => commitmentAt(newPatientSecret(), 0));
  const roots = [];
  for (const order of [commitments, [...commitments].reverse()]) {
    const world = await World.create();
    const { pharmacy, prescriber, lot } = await stockedPharmacy(world);
    const issued = await world.issuePermit(prescriber, "50");
    for (const commitment of order) await world.dispense(pharmacy, lot.id, issued, "1", commitment);
    roots.push(await world.seal(lot.id));
  }
  assert.equal(roots[0], roots[1]);
});

test("resending a stale seal changes nothing", async () => {
  const world = await World.create();
  const { pharmacy, prescriber, lot } = await stockedPharmacy(world);
  const issued = await world.issuePermit(prescriber, "50");
  const first = commitmentAt(newPatientSecret(), 0);
  const second = commitmentAt(newPatientSecret(), 0);
  await world.dispense(pharmacy, lot.id, issued, "1", first);
  await world.seal(lot.id);
  const tree = await world.entity<TreeSegment>(`tree:${lot.id}:0`);

  const stale = { lotId: lot.id, commitments: [first.toString()] };
  assert.equal((await world.run(RELAY, "seal", stale)).sealed, 0);
  assert.deepEqual(await world.entity<TreeSegment>(`tree:${lot.id}:0`), tree);

  await world.dispense(pharmacy, lot.id, issued, "1", second);
  const mixed = { lotId: lot.id, commitments: [first.toString(), second.toString()] };
  assert.equal((await world.run(RELAY, "seal", mixed)).sealed, 1);
  assert.equal((await world.entity<TreeSegment>(`tree:${lot.id}:0`))?.size, 2);
});

test("only the relay seals, and a seal names well-formed fills", async () => {
  const world = await World.create();
  const { pharmacy, lot } = await stockedPharmacy(world);
  const valid = { lotId: lot.id, commitments: ["7"] };
  await assert.rejects(world.run(OPERATOR, "seal", valid), { code: "FORBIDDEN" });
  await assert.rejects(world.run(pharmacy.actor, "seal", valid), { code: "FORBIDDEN" });
  for (const commitments of [[], "7", ["x"], Array.from({ length: 201 }, (_, i) => String(i))])
    await assert.rejects(world.run(RELAY, "seal", { lotId: lot.id, commitments }), {
      code: "INVALID_SEAL",
    });
  await assert.rejects(world.run(RELAY, "seal", { ...valid, lotId: "missing" }), {
    code: "LOT_NOT_FOUND",
  });
  assert.equal((await world.run(RELAY, "seal", valid)).sealed, 0, "an unknown fill is skipped");
});

test("totals come from pharmacy stock, and the recall covers them", async () => {
  const world = await World.create();
  const { pharmacy, prescriber, regulator, lot } = await stockedPharmacy(world);
  const issued = await world.issuePermit(prescriber, "50");
  await world.dispense(pharmacy, lot.id, issued, "4");
  await world.dispense(pharmacy, lot.id, issued, "6");
  await world.recall(regulator, lot.id);

  const view = await snapshot(world.repo, regulator.actor);
  const listed = view.lots.find((entry) => entry.id === lot.id);
  assert.equal(listed?.dispensedUnits, "10");
  assert.equal(listed?.dispenseRecords, 2);
  assert.equal(view.recalls[0]?.cutoffRecords, 2);
});

/** A recalled lot holding `records` fills, one of them the patient's, already sealed. */
async function recalledLot(records: number, { sealFirst = true } = {}) {
  const world = await World.create();
  const { pharmacy, prescriber, regulator, lot } = await stockedPharmacy(world);
  const issued = await world.issuePermit(prescriber, "50");
  const secret = newPatientSecret();
  await world.dispense(pharmacy, lot.id, issued, "1", commitmentAt(secret, 0));
  for (let i = 1; i < records; i++) await world.dispense(pharmacy, lot.id, issued, "1");
  if (sealFirst) await world.seal(lot.id);
  const recall = await world.recall(regulator, lot.id);
  return { world, lot, recall, secret };
}

async function acknowledgement({
  world,
  lot,
  recall,
  secret,
}: Awaited<ReturnType<typeof recalledLot>>) {
  const listed = await world.repo.list<Leaf>(`leaf:${lot.id}:0:`);
  const leaves = Object.keys(listed)
    .sort()
    .map((key) => listed[key]!.commitment);
  const proved = await proveMembership({
    snarkjs,
    wasm: artifacts.wasm,
    zkey: artifacts.zkey,
    secret,
    index: 0,
    leaves,
    leafIndex: leaves.indexOf(commitmentAt(secret, 0).toString()),
    externalNullifier: topic(NETWORK, "ack", recall.id),
    signalHash: signal("ack", 1, ""),
  });
  return {
    recallId: recall.id,
    segment: 0,
    root: proved.root.toString(),
    nullifierHash: proved.nullifierHash.toString(),
    proof: proved.proof,
    action: 1,
  };
}

const floored = (world: World) => world.options({ anonymityFloor: 5 });

test("a valid proof on a lot below the floor is refused by the ledger", async () => {
  const state = await recalledLot(4);
  const payload = await acknowledgement(state);
  await assert.rejects(
    execute(state.world.repo, RELAY, "acknowledge", payload, "request-below", floored(state.world)),
    { code: "ANONYMITY_FLOOR" },
  );
  const accepted = await state.world.run(RELAY, "acknowledge", payload);
  assert.equal(accepted.accepted, true, "the same proof passes with no floor, so only size failed");
});

test("a lot at the floor accepts the proof", async () => {
  const state = await recalledLot(5);
  const payload = await acknowledgement(state);
  const result = await execute(
    state.world.repo,
    RELAY,
    "acknowledge",
    payload,
    "request-at-floor",
    floored(state.world),
  );
  assert.equal(result.accepted, true);
});

test("fills sealed after the recall can still respond", async () => {
  const state = await recalledLot(5, { sealFirst: false });
  await state.world.seal(state.lot.id);
  const payload = await acknowledgement(state);
  const result = await execute(
    state.world.repo,
    RELAY,
    "acknowledge",
    payload,
    "request-late-seal",
    floored(state.world),
  );
  assert.equal(result.accepted, true);
});

test("a pending fill written with a leading zero is skipped, not allowed to block its lot", async () => {
  const world = await World.create();
  const { pharmacy, prescriber, lot } = await stockedPharmacy(world);
  const issued = await world.issuePermit(prescriber, "10");
  const commitment = commitmentAt(newPatientSecret(), 0).toString();
  await world.dispense(pharmacy, lot.id, issued, "1", BigInt(commitment));
  // Dispense refuses padded commitments, but a ledger may still hold one; it must not block sealing.
  const padded = `0${commitmentAt(newPatientSecret(), 7)}`;
  await world.repo.put(`pending:${lot.id}:${padded}`, { lotId: lot.id, commitment: padded });

  const result = await world.run(RELAY, "seal", {
    lotId: lot.id,
    commitments: [padded, commitment],
  });
  assert.equal(result.sealed, 1, "the plain fill is sealed; the padded one is not");
  // The padded entry is removed, or the sealer would name it again on every pass.
  assert.equal(await world.repo.get(`pending:${lot.id}:${padded}`), null);
});
