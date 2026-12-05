// The Fabric public feed must release exactly what the local ledger's feed releases.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { Context } from "fabric-contract-api";
import { projectPublicFeed } from "@lotus/domain";
import { Lotus } from "../src/contract.ts";

/** Ledger state with fields that must never reach the public feed. */
const entities: Record<string, object> = {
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

const bytes = (value: object) => Buffer.from(JSON.stringify(value));
const ctx = {
  clientIdentity: { getMSPID: () => "Org1MSP", getID: () => "test-identity" },
  stub: {
    getState: async (key: string) => (entities[key] ? bytes(entities[key]) : Buffer.alloc(0)),
    getStateByRange: async function* (start: string, end: string) {
      for (const key of Object.keys(entities).sort())
        if (key >= start && key < end) yield { key, value: bytes(entities[key]!) };
    },
    getTxTimestamp: () => ({ seconds: 200 }),
  },
} as unknown as Context;

it("Fabric PublicFeed uses the same allow-list and manufacturer resolution as the local feed", async () => {
  assert.deepEqual(
    projectPublicFeed(entities, { network: "test-network", checkedAt: 200000, anonymityFloor: 5 }),
    expected,
  );
  assert.deepEqual(await new Lotus().PublicFeed(ctx), expected);
  assert.deepEqual(await new Lotus().PublicObject(ctx, "lot:lot-1"), expected.lots[0]);
});

it("PublicObject releases only an organization's public fields", async () => {
  assert.deepEqual(await new Lotus().PublicObject(ctx, "org:maker"), {
    id: "maker",
    name: "Public manufacturer",
    type: "manufacturer",
    active: true,
  });
});
