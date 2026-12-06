// Tests for turning chaincode refusals into HTTP errors on the Fabric ledger, so a refusal gets
// the same status as on the local ledger instead of looking like a server fault.
import assert from "node:assert/strict";
import { test } from "node:test";
import { HttpError } from "../src/http/errors.ts";
import { FabricLedger, translateChaincodeError } from "../src/ledger/fabric.ts";
import type { Actor } from "../src/types.ts";

test("a refusal reported by the Fabric Gateway becomes an HttpError with its own status", () => {
  // The Gateway puts the chaincode's message inside the details of an error with no HTTP status.
  const gatewayError = Object.assign(new Error("10 ABORTED: failed to evaluate transaction"), {
    code: 10,
    details: [{ message: "chaincode response 500, FORBIDDEN(403): This document is restricted." }],
  });
  const translated = translateChaincodeError(gatewayError);
  assert.ok(translated instanceof HttpError);
  assert.equal(translated.status, 403);
  assert.equal(translated.code, "FORBIDDEN");
  assert.equal(translated.message, "This document is restricted.");
});

test("a refusal relayed by FireFly is translated the same way", () => {
  const relayed = new Error(
    "FF10111: chaincode error: CONFLICT(409): Certificate is already assigned.",
  );
  const translated = translateChaincodeError(relayed);
  assert.ok(translated instanceof HttpError);
  assert.equal(translated.status, 409);
});

test("any other failure is returned unchanged, to be handled as a server fault", () => {
  const outage = new Error("14 UNAVAILABLE: No connection established");
  assert.equal(translateChaincodeError(outage), outage);
});

const PUBLIC_READER = {
  id: "lotus-operator",
  role: "operator",
  orgId: null,
  active: true,
} as Actor;
const STAFF = { id: "member-1", role: "pharmacy", orgId: "org-1", active: true } as Actor;

/**
 * A FabricLedger with no network behind it: only the fields a read uses, and a peer that refuses
 * every read with `message`. Built from the class's prototype, so the constructor never connects.
 */
function ledgerWhosePeerRefuses(message: string): FabricLedger {
  const refusal = Object.assign(new Error("10 ABORTED: failed to evaluate transaction"), {
    code: 10,
    details: [{ message: `chaincode response 500, ${message}` }],
  });
  const contract = { evaluateTransaction: () => Promise.reject(refusal) };
  return Object.assign(Object.create(FabricLedger.prototype), {
    firefly: null,
    connection: { config: { publicReader: PUBLIC_READER }, contract: async () => contract },
  });
}

test("a refusal to a staff member's read keeps its status", async () => {
  const ledger = ledgerWhosePeerRefuses("FORBIDDEN(403): This document is restricted.");
  await assert.rejects(ledger.get("document:d1", STAFF), { status: 403, code: "FORBIDDEN" });
});

test("a refusal to the API's own public reader is a server fault, not a quiet 403", async () => {
  // The public reader is the API's identity: if the ledger refuses it, the server is misconfigured.
  const ledger = ledgerWhosePeerRefuses(
    "UNKNOWN_IDENTITY(403): Identity is not enrolled as a LOTUS actor.",
  );
  await assert.rejects(ledger.get("lot:l1"), (error: unknown) => !(error instanceof HttpError));
});

test("a refusal of what the public reader asked for keeps its status, as for staff", async () => {
  // An anonymous visitor asking for a private document reads as the public reader; being told
  // no is the expected answer, not a server fault.
  const ledger = ledgerWhosePeerRefuses("FORBIDDEN(403): This document is restricted.");
  await assert.rejects(ledger.get("document:d1"), { status: 403, code: "FORBIDDEN" });
});

test("a refusal of the relay's own identity on a command is a server fault, not a quiet 403", async () => {
  const refusal = Object.assign(new Error("10 ABORTED: failed to endorse transaction"), {
    code: 10,
    details: [{ message: "chaincode response 500, ACTOR_REVOKED(403): Actor is revoked." }],
  });
  const contract = { submit: () => Promise.reject(refusal) };
  const ledger = Object.assign(Object.create(FabricLedger.prototype), {
    firefly: null,
    connection: { config: { publicReader: PUBLIC_READER }, contract: async () => contract },
  }) as FabricLedger;
  const relay = { id: "anonymous-relay", role: "relay", orgId: null, active: true } as Actor;
  await assert.rejects(
    ledger.run(relay, "report", { lotId: "l1" }, "request-0001"),
    (error: unknown) => !(error instanceof HttpError),
  );
});
