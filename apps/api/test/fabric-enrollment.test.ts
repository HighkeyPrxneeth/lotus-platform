// Tests for handing a newly joined staff member a Fabric certificate from the pool, with a stand-in
// for the network.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { fabricIdentityString } from "../src/ledger/fabric-connection.ts";
import { FabricLedger } from "../src/ledger/fabric.ts";
import type { Actor } from "../src/types.ts";

/** Two spare certificates, as a network's identity pool lists them (test-only, no private keys). */
const pool = [1, 2].map((n) => ({
  mspId: "Org1MSP",
  endpoint: "localhost:7051",
  peerHost: "peer0.org1.example.com",
  certificate: join(import.meta.dirname, "fixtures", `pool-user-${n}.pem`),
  privateKey: "unused",
  tlsCertificate: "unused",
}));

const OPERATOR = { id: "lotus-operator", role: "operator", orgId: null, active: true } as Actor;
const NEW_PHARMACIST = { id: "member-7", role: "pharmacy", orgId: "org-1", active: true } as Actor;

test("a pool certificate the ledger already assigned is skipped for the next one", async () => {
  const saved: { actorId: string; certificate: string }[] = [];
  const contract = {
    // The ledger already holds pool-user-1 (gateway.json lost track of it, say).
    submitTransaction: async (_name: string, _mspId: string, identityId: string) => {
      if (identityId === fabricIdentityString(pool[0]!.certificate))
        throw new Error("chaincode response 500, CONFLICT(409): Certificate is already assigned.");
    },
  };
  const ledger = Object.assign(Object.create(FabricLedger.prototype), {
    enrollmentQueue: Promise.resolve(),
    takenCertificates: new Set<string>(),
    connection: {
      config: { identities: {}, identityPool: pool },
      contract: async () => contract,
      saveIdentity: (actorId: string, identity: { certificate: string }) =>
        saved.push({ actorId, certificate: identity.certificate }),
    },
  }) as FabricLedger;

  await ledger.enrollIdentity(OPERATOR, NEW_PHARMACIST);
  assert.deepEqual(saved, [{ actorId: "member-7", certificate: pool[1]!.certificate }]);
});
