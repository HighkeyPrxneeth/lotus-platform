// Tests for turning chaincode refusals into HTTP errors on the Fabric ledger, so a refusal gets
// the same status as on the local ledger instead of looking like a server fault.
import assert from "node:assert/strict";
import { test } from "node:test";
import { HttpError } from "../src/http/errors.ts";
import { translateChaincodeError } from "../src/ledger/fabric.ts";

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
