// Registering a medicine lot: its stock, its id, input checks and its certificate document.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import type { LedgerDocument, Lot } from "../src/index.ts";
import { NOW, supplyChain, World } from "./support/world.ts";

test("registering a lot credits the manufacturer's available stock", async () => {
  const world = await World.create();
  const { maker } = await supplyChain(world);
  const lot = await world.registerLot(maker, { quantity: "750" });
  const expectedId =
    "0x" +
    createHash("sha256")
      .update(`${maker.organization.id}\0NDC\0${"0093-4155"}\0AMX-2401`)
      .digest("hex");
  assert.equal(lot.id, expectedId);
  assert.equal(lot.quantity, "750");
  assert.equal(lot.manufacturerId, maker.organization.id);
  assert.equal(lot.registeredAt, NOW);
  assert.deepEqual(await world.stock(lot.id, maker), {
    lotId: lot.id,
    orgId: maker.organization.id,
    available: "750",
    quarantine: "0",
    inTransit: "0",
    inbound: "0",
    dispensed: "0",
    returned: "0",
    shrinkage: "0",
    fills: 0,
  });
});

test("the same product and lot number can be issued only once per manufacturer", async () => {
  const world = await World.create();
  const { maker } = await supplyChain(world);
  const rival = await world.member("manufacturer", "Rival Labs");
  const lot = await world.registerLot(maker);
  const before = world.repo.dump();
  await assert.rejects(world.registerLot(maker, { quantity: "5" }), {
    code: "LOT_EXISTS",
    status: 409,
  });
  assert.equal(world.repo.dump(), before);
  const rivalLot = await world.registerLot(rival);
  assert.notEqual(rivalLot.id, lot.id, "lot ids are scoped to the manufacturer");
  const otherNumber = await world.registerLot(maker, { lotNumber: "AMX-2402" });
  assert.notEqual(otherNumber.id, lot.id);
});

test("lot registration validates its inputs and role", async () => {
  const world = await World.create();
  const { maker, pharmacy } = await supplyChain(world);
  await assert.rejects(world.registerLot(pharmacy), { code: "FORBIDDEN" });
  await assert.rejects(world.registerLot(maker, { quantity: "0" }), { code: "INVALID_QUANTITY" });
  await assert.rejects(world.registerLot(maker, { quantity: "-4" }), { code: "INVALID_QUANTITY" });
  await assert.rejects(world.registerLot(maker, { quantity: "1".repeat(19) }), {
    code: "INVALID_QUANTITY",
  });
  await assert.rejects(world.registerLot(maker, { expiry: NOW }), { code: "LOT_EXPIRED" });
  await assert.rejects(world.registerLot(maker, { name: " " }), { code: "INVALID_INPUT" });
  await assert.rejects(world.registerLot(maker, { documentId: "missing" }), {
    code: "DOCUMENT_NOT_FOUND",
  });
});

test("a certificate must be a document of the registering manufacturer", async () => {
  const world = await World.create();
  const { maker, distributor } = await supplyChain(world);
  const digest = "a".repeat(64);
  const { document } = await world.run<{ document: LedgerDocument }>(
    distributor.actor,
    "registerDocument",
    {
      id: "distributor-doc",
      name: "Manifest.pdf",
      digest,
    },
  );
  assert.equal(document.mime, "application/octet-stream");
  await assert.rejects(world.registerLot(maker, { documentId: document.id }), {
    code: "DOCUMENT_NOT_FOUND",
  });
  await world.run(maker.actor, "registerDocument", {
    id: "maker-coa",
    name: "Certificate of analysis.pdf",
    digest,
    mime: "application/pdf",
    storage: "ipfs",
    cid: "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi",
    ciphertextDigest: "b".repeat(64),
  });
  const lot = await world.registerLot(maker, { documentId: "maker-coa" });
  assert.equal(lot.documentId, "maker-coa");
  assert.equal((await world.entity<LedgerDocument>("document:maker-coa"))?.storage, "ipfs");
  await assert.rejects(
    world.run(maker.actor, "registerDocument", { id: "bad", name: "x", digest, storage: "ipfs" }),
    { code: "INVALID_DOCUMENT_STORAGE" },
  );
  await assert.rejects(
    world.run(maker.actor, "registerDocument", { id: "bad", name: "x", digest: "XYZ" }),
    { code: "INVALID_DIGEST" },
  );
  assert.equal((await world.entity<Lot>(`lot:${lot.id}`))?.documentId, "maker-coa");
});

test("a document id is registered once, so nobody can take over another organization's document", async () => {
  const world = await World.create();
  const { maker, distributor } = await supplyChain(world);
  const original = { id: "maker-coa", name: "Certificate of analysis.pdf", digest: "a".repeat(64) };
  await world.run(maker.actor, "registerDocument", original);
  const before = world.repo.dump();
  // The same id with another digest, made public: by another organization, and by the owner.
  const takeover = { ...original, digest: "b".repeat(64), public: true };
  for (const member of [distributor, maker])
    await assert.rejects(world.run(member.actor, "registerDocument", takeover), {
      code: "DOCUMENT_EXISTS",
      status: 409,
    });
  assert.equal(world.repo.dump(), before, "the original record is unchanged");
});
