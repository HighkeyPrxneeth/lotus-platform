/**
 * The command runner itself: the exported command set, request ids and replays, and which
 * actors may run commands at all.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { COMMANDS, DomainError, execute, ROLES } from "../src/index.ts";
import { OPERATOR, World } from "./support/world.ts";

test("exports the command set and roles clients rely on", () => {
  assert.deepEqual(Object.keys(COMMANDS).sort(), [
    "acknowledge",
    "createOrganization",
    "dispense",
    "dispenseBatch",
    "issuePermit",
    "quarantine",
    "recall",
    "receive",
    "registerActor",
    "registerDocument",
    "registerLot",
    "report",
    "revokeActor",
    "seal",
    "ship",
    "shrinkage",
    "transferPermit",
  ]);
  assert.deepEqual(ROLES, [
    "manufacturer",
    "distributor",
    "pharmacy",
    "prescriber",
    "regulator",
    "operator",
    "auditor",
  ]);
  const error = new DomainError("CODE", "Message");
  assert.equal(error.status, 400);
  assert.ok(error instanceof Error);
});

test("rejects malformed request ids and unknown commands without writing", async () => {
  const world = await World.create();
  const before = world.repo.dump();
  await assert.rejects(world.run(OPERATOR, "createOrganization", {}, "short"), {
    code: "INVALID_REQUEST_ID",
  });
  await assert.rejects(world.run(OPERATOR, "dropTables", {}), { code: "UNKNOWN_COMMAND" });
  await assert.rejects(world.run(OPERATOR, "constructor", {}), { code: "UNKNOWN_COMMAND" });
  assert.equal(world.repo.dump(), before);
});

test("replaying a request id returns the stored receipt; different content conflicts", async () => {
  const world = await World.create();
  const payload = { type: "pharmacy", name: "Lakeside Pharmacy", region: 2 };
  const first = await world.run(OPERATOR, "createOrganization", payload, "org-request-1");
  const writes = world.repo.writes;
  const again = await world.run(OPERATOR, "createOrganization", payload, "org-request-1");
  assert.deepEqual(again, first);
  assert.equal(world.repo.writes, writes, "a replay writes nothing");
  await assert.rejects(
    world.run(OPERATOR, "createOrganization", { ...payload, name: "Other" }, "org-request-1"),
    { code: "IDEMPOTENCY_CONFLICT", status: 409 },
  );
});

test("only registered, active actors of active organizations may run commands", async () => {
  const world = await World.create();
  const pharmacy = await world.member("pharmacy", "Lakeside Pharmacy");
  await assert.rejects(
    world.run({ id: "stranger", orgId: null, role: "operator" }, "createOrganization", {}),
    { code: "FORBIDDEN", status: 403 },
  );
  await assert.rejects(
    world.run({ ...pharmacy.actor, role: "manufacturer" }, "registerLot", {}),
    { code: "FORBIDDEN" },
    "the claimed role must match the registered one",
  );
  await world.run(OPERATOR, "revokeActor", { id: pharmacy.actor.id });
  await assert.rejects(world.run(pharmacy.actor, "quarantine", {}), {
    code: "FORBIDDEN",
    message: "This actor is not active.",
  });
  await assert.rejects(world.run(OPERATOR, "revokeActor", { id: OPERATOR.id }), {
    code: "FORBIDDEN",
  });
});

test("organizations and actors must agree on role", async () => {
  const world = await World.create();
  const pharmacy = await world.member("pharmacy", "Lakeside Pharmacy");
  await assert.rejects(world.run(OPERATOR, "createOrganization", { type: "operator", name: "X" }), {
    code: "INVALID_ROLE",
  });
  await assert.rejects(
    world.run(OPERATOR, "registerActor", {
      id: "wrong-role",
      orgId: pharmacy.organization.id,
      role: "manufacturer",
      name: "Wrong",
    }),
    { code: "INVALID_ORGANIZATION" },
  );
  await assert.rejects(
    world.run(OPERATOR, "registerActor", {
      id: pharmacy.actor.id,
      orgId: pharmacy.organization.id,
      role: "pharmacy",
      name: "Duplicate",
    }),
    { code: "ACTOR_EXISTS" },
  );
  await assert.rejects(
    world.run(pharmacy.actor, "createOrganization", { type: "pharmacy", name: "Shadow" }),
    { code: "FORBIDDEN" },
  );
});

test("works with a synchronous store that stages writes", async () => {
  const entries = new Map<string, unknown>([
    ["actor:operator", { ...OPERATOR, name: "Operator", active: true }],
  ]);
  const staged = new Map<string, unknown>();
  const store = {
    get: (key: string) => entries.get(key) ?? null,
    put: (key: string, value: unknown) => staged.set(key, value),
    delete: (key: string) => staged.delete(key),
  };
  const receipt = await execute(
    store,
    OPERATOR,
    "createOrganization",
    { type: "regulator", name: "Drug Safety Authority" },
    "staged-request",
    { now: 1, network: "n", signalThreshold: 3, anonymityFloor: 5, verificationKey: null },
  );
  assert.equal(receipt.committedAt, 1);
  assert.deepEqual([...staged.keys()], ["org:staged-request", "command:staged-request"]);
});
