// Tests for the final error handler: which errors reach the client as they are, and which are
// replaced by a generic server error.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { NextFunction, Request, Response } from "express";
import { DomainError } from "@lotus/domain";
import { errorHandler, HttpError } from "../src/http/errors.ts";

/** Runs the handler with a stand-in response and returns the status and JSON body it sent. */
function handle(error: unknown): { status: number; body: any } {
  const sent = { status: 0, body: undefined as any };
  const res = {
    headersSent: false,
    status(code: number) {
      sent.status = code;
      return this;
    },
    json(body: unknown) {
      sent.body = body;
      return this;
    },
  } as unknown as Response;
  errorHandler(error, {} as Request, res, (() => {}) as NextFunction);
  return sent;
}

test("an error with no HTTP status is a server fault, and its details stay on the server", (t) => {
  const logged = t.mock.method(console, "error", () => {});
  const sqliteFailure = Object.assign(new Error("no such column: secretColumn"), {
    code: "ERR_SQLITE_ERROR",
  });
  const { status, body } = handle(sqliteFailure);
  assert.equal(status, 500);
  assert.equal(body.error.code, "SERVER_ERROR");
  assert.doesNotMatch(body.error.message, /secretColumn/);
  assert.equal(logged.mock.callCount(), 1, "the details are logged on the server");
});

test("rule and HTTP errors still reach the client with their own status, code and message", () => {
  assert.deepEqual(handle(new DomainError("PERMIT_EXPIRED", "Prescription has expired.")), {
    status: 400,
    body: { error: { code: "PERMIT_EXPIRED", message: "Prescription has expired." } },
  });
  assert.deepEqual(handle(new HttpError(409, "DRAFT_ID_TAKEN", "Taken.")), {
    status: 409,
    body: { error: { code: "DRAFT_ID_TAKEN", message: "Taken." } },
  });
});

test("a request field that overrides toString is refused as bad input, not a server fault", async (t) => {
  const { startService } = await import("./support/harness.ts");
  const logged = t.mock.method(console, "error", () => {});
  const { base } = await startService(t);
  // { toString: 1 } makes String() throw on the server, wherever a field is read as text.
  const response = await fetch(`${base}/api/join`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: base },
    body: JSON.stringify({ token: { toString: 1 }, password: "Staff-test-passphrase-123" }),
  });
  assert.equal(response.status, 400);
  assert.equal(logged.mock.callCount(), 0, "nothing for the server log");
});
