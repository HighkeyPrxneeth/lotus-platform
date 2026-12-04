/**
 * Moving stock between organizations: shipping, accepting, rejecting, returns, shrinkage and
 * the rule that no stock bucket goes negative.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Stock } from "../src/index.ts";
import { DAY, supplyChain, World } from "./support/world.ts";

const buckets = (stock: Stock | null) =>
  stock && {
    available: stock.available,
    quarantine: stock.quarantine,
    inTransit: stock.inTransit,
    inbound: stock.inbound,
    returned: stock.returned,
  };

test("shipping moves units into transit until the recipient accepts them", async () => {
  const world = await World.create();
  const { maker, distributor, pharmacy } = await supplyChain(world);
  const lot = await world.registerLot(maker);

  const shipment = await world.ship(maker, distributor, lot.id, "300");
  assert.equal(shipment.status, "pending");
  assert.equal(shipment.sourceBucket, "available");
  assert.deepEqual(buckets(await world.stock(lot.id, maker)), {
    available: "700",
    quarantine: "0",
    inTransit: "300",
    inbound: "0",
    returned: "0",
  });
  assert.equal(await world.stock(lot.id, distributor), null);

  await assert.rejects(world.resolve(pharmacy, shipment.id, "accept"), {
    code: "FORBIDDEN",
    message: "Only the named recipient can resolve this shipment.",
  });
  await assert.rejects(
    world.run(distributor.actor, "receive", { shipmentId: shipment.id, action: "maybe" }),
    { code: "INVALID_INPUT" },
  );

  const accepted = await world.resolve(distributor, shipment.id, "accept");
  assert.equal(accepted.status, "accepted");
  assert.equal(accepted.resolvedAt, world.clock);
  assert.equal((await world.stock(lot.id, maker))?.inTransit, "0");
  assert.deepEqual(buckets(await world.stock(lot.id, distributor)), {
    available: "300",
    quarantine: "0",
    inTransit: "0",
    inbound: "0",
    returned: "0",
  });
  await assert.rejects(world.resolve(distributor, shipment.id, "reject"), {
    code: "SHIPMENT_RESOLVED",
    status: 409,
  });
});

test("pharmacies count accepted units as inbound for stock closure", async () => {
  const world = await World.create();
  const { maker, distributor, pharmacy } = await supplyChain(world);
  const lot = await world.registerLot(maker);
  await world.deliver(maker, distributor, lot.id, "300");
  await world.deliver(distributor, pharmacy, lot.id, "120");
  assert.deepEqual(buckets(await world.stock(lot.id, pharmacy)), {
    available: "120",
    quarantine: "0",
    inTransit: "0",
    inbound: "120",
    returned: "0",
  });
});

test("rejecting a shipment restores the sender's source bucket", async () => {
  const world = await World.create();
  const { maker, distributor, pharmacy } = await supplyChain(world);
  const lot = await world.registerLot(maker);
  await world.deliver(maker, distributor, lot.id, "300");
  await world.deliver(distributor, pharmacy, lot.id, "100");

  const returned = await world.ship(pharmacy, distributor, lot.id, "40", {
    kind: "return",
    reason: "Damaged cartons",
  });
  assert.equal(returned.kind, "return");
  assert.deepEqual(buckets(await world.stock(lot.id, pharmacy)), {
    available: "60",
    quarantine: "0",
    inTransit: "40",
    inbound: "100",
    returned: "40",
  });
  await world.resolve(distributor, returned.id, "reject");
  assert.deepEqual(buckets(await world.stock(lot.id, pharmacy)), {
    available: "100",
    quarantine: "0",
    inTransit: "0",
    inbound: "100",
    returned: "0",
  });
  assert.equal((await world.stock(lot.id, distributor))?.available, "200");
});

test("returns land in the recipient's quarantine and draw from the sender's quarantine first", async () => {
  const world = await World.create();
  const { maker, distributor } = await supplyChain(world);
  const lot = await world.registerLot(maker);
  await world.deliver(maker, distributor, lot.id, "300");
  await world.run(distributor.actor, "quarantine", { lotId: lot.id, quantity: "50" });

  const back = await world.ship(distributor, maker, lot.id, "50", { kind: "return" });
  assert.equal(back.sourceBucket, "quarantine");
  await world.resolve(maker, back.id, "accept");
  assert.equal((await world.stock(lot.id, distributor))?.quarantine, "0");
  assert.equal((await world.stock(lot.id, distributor))?.available, "250");
  assert.deepEqual(buckets(await world.stock(lot.id, maker)), {
    available: "700",
    quarantine: "50",
    inTransit: "0",
    inbound: "0",
    returned: "0",
  });
});

test("no stock bucket can go negative, and a failed command writes nothing", async () => {
  const world = await World.create();
  const { maker, distributor } = await supplyChain(world);
  const lot = await world.registerLot(maker, { quantity: "100" });
  const before = world.repo.dump();
  await assert.rejects(world.ship(maker, distributor, lot.id, "101"), {
    code: "INSUFFICIENT_STOCK",
  });
  await assert.rejects(world.run(maker.actor, "quarantine", { lotId: lot.id, quantity: "101" }), {
    code: "INSUFFICIENT_STOCK",
  });
  await assert.rejects(
    world.run(maker.actor, "shrinkage", {
      lotId: lot.id,
      quantity: "1",
      bucket: "quarantine",
      reason: "Broken vial",
    }),
    { code: "INSUFFICIENT_STOCK" },
  );
  await assert.rejects(world.ship(distributor, maker, lot.id, "1"), { code: "INSUFFICIENT_STOCK" });
  assert.equal(world.repo.dump(), before);

  await world.ship(maker, distributor, lot.id, "100");
  assert.equal((await world.stock(lot.id, maker))?.available, "0");
});

test("shrinkage writes off units with a documented reason", async () => {
  const world = await World.create();
  const { maker } = await supplyChain(world);
  const lot = await world.registerLot(maker, { quantity: "100" });
  await assert.rejects(
    world.run(maker.actor, "shrinkage", { lotId: lot.id, quantity: "3", reason: "" }),
    { code: "INVALID_INPUT" },
  );
  const { requestId } = await world.run(maker.actor, "shrinkage", {
    lotId: lot.id,
    quantity: "3",
    reason: "Broken vials",
  });
  const stock = await world.stock(lot.id, maker);
  assert.equal(stock?.available, "97");
  assert.equal(stock?.shrinkage, "3");
  assert.deepEqual(await world.entity(`adjustment:${requestId}`), {
    id: requestId,
    lotId: lot.id,
    orgId: maker.organization.id,
    quantity: "3",
    bucket: "available",
    reason: "Broken vials",
    at: world.clock,
  });
});

test("recipients must be other active stock holders", async () => {
  const world = await World.create();
  const { maker, prescriber } = await supplyChain(world);
  const lot = await world.registerLot(maker);
  await assert.rejects(world.ship(maker, prescriber, lot.id, "1"), { code: "INVALID_RECIPIENT" });
  await assert.rejects(world.ship(maker, maker, lot.id, "1"), { code: "INVALID_RECIPIENT" });
  await assert.rejects(world.ship(prescriber, maker, lot.id, "1"), { code: "FORBIDDEN" });
});

test("recalled or expired stock moves only as a return, into quarantine", async () => {
  const world = await World.create();
  const { maker, distributor, regulator } = await supplyChain(world);
  const lot = await world.registerLot(maker, { expiry: world.clock + 10 * DAY });
  const pending = await world.ship(maker, distributor, lot.id, "100");

  world.clock += 11 * DAY;
  await assert.rejects(world.ship(maker, distributor, lot.id, "1"), { code: "LOT_EXPIRED" });
  await world.resolve(distributor, pending.id, "accept");
  assert.equal((await world.stock(lot.id, distributor))?.quarantine, "100", "expired on arrival");

  const fresh = await world.registerLot(maker, { lotNumber: "AMX-2402" });
  await world.recall(regulator, fresh.id);
  await assert.rejects(world.ship(maker, distributor, fresh.id, "1"), { code: "LOT_RECALLED" });
  const back = await world.ship(maker, distributor, fresh.id, "10", { kind: "return" });
  await world.resolve(distributor, back.id, "accept");
  assert.equal((await world.stock(fresh.id, distributor))?.quarantine, "10");
});
