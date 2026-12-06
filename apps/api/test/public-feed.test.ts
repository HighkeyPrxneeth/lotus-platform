// Tests that the public feed publishes only allow-listed fields, while staff still see every field
// of a lot. chaincode/test/public-feed.test.ts checks that Fabric builds the same feed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { projectPublicFeed, projectSnapshot } from "@lotus/domain";

/** Ledger records by key, each with extra fields that must never reach the public feed. */
const entities: Record<string, Record<string, unknown>> = {
  "org:maker": {
    id: "maker",
    name: "Public manufacturer",
    active: true,
    type: "manufacturer",
    privateContact: "hidden",
  },
  "lot:lot-1": {
    id: "lot-1",
    name: "Medicine",
    code: "001",
    namespace: "NDC",
    lotNumber: "L1",
    expiry: 9999999999,
    documentId: "certificate",
    registeredAt: 10,
    recallId: "recall-1",
    manufacturerId: "maker",
    quantity: "1000",
    reportCount: 1,
    severitySum: 3,
    safetySignal: true,
    currentSegment: 0,
    unexpectedPrivateField: "must never be published",
  },
  "recall:recall-1": {
    id: "recall-1",
    lotId: "lot-1",
    classification: 1,
    reason: "Quality",
    instructions: "Contact pharmacy",
    documentId: null,
    issuedAt: 20,
    regulatorId: "authority",
    acks: 1,
    actions: { 1: 1 },
    fromSignal: true,
    unexpectedPrivateField: "hidden",
  },
  "leaf:lot-1:0:000000": {
    lotId: "lot-1",
    commitment: "123",
    leafIndex: 0,
    segment: 0,
    quantity: "20",
    region: 1,
    orgId: "pharmacy",
  },
  "pending:lot-1:456": { lotId: "lot-1", commitment: "456", unexpectedPrivateField: "hidden" },
  "root:lot-1:0:123": { at: 11, size: 1, unexpectedPrivateField: "hidden" },
  configuration: { network: "test-network", anonymityFloor: 5 },
  "identity:Org1MSP:test-identity": { actorId: "operator" },
  "actor:operator": { id: "operator", role: "operator", active: true, orgId: null },
};

const expected = {
  lots: [
    {
      id: "lot-1",
      name: "Medicine",
      code: "001",
      namespace: "NDC",
      lotNumber: "L1",
      expiry: 9999999999,
      documentId: "certificate",
      registeredAt: 10,
      recallId: "recall-1",
      manufacturer: "Public manufacturer",
    },
  ],
  recalls: [
    {
      id: "recall-1",
      lotId: "lot-1",
      classification: 1,
      reason: "Quality",
      instructions: "Contact pharmacy",
      documentId: null,
      issuedAt: 20,
    },
  ],
  leaves: [{ lotId: "lot-1", commitment: "123", leafIndex: 0, segment: 0 }],
  pending: [{ lotId: "lot-1", commitment: "456" }],
  roots: [{ key: "root:lot-1:0:123" }],
  network: "test-network",
  checkedAt: 200000,
  anonymityFloor: 5,
};

test("public release rejects operational and future fields while staff retain detailed lot state", () => {
  assert.deepEqual(
    projectPublicFeed(entities, { network: "test-network", checkedAt: 200000, anonymityFloor: 5 }),
    expected,
  );
  const keyed = Object.fromEntries(
    Object.entries(entities).map(([key, value]) => [key, { ...value, _key: key }]),
  );
  const lot = projectSnapshot(keyed, { id: "operator", role: "operator", orgId: null }).lots[0]!;
  assert.equal(lot.quantity, "1000");
  assert.equal(lot.reportCount, 1);
  assert.equal(lot.manufacturer, "Public manufacturer");
});
