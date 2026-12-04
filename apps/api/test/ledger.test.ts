/**
 * Tests for the public ledger views: status, the activity feed (its fields, order and
 * survival across a restart), the live stream, and turning Fabric events into activity.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { createApp } from "../src/app.ts";
import { activityFromCommit, activityFromFireFly } from "../src/ledger/fabric-activity.ts";
import { ActivityLog, toActivityItem } from "../src/services/activity.ts";
import { client, inOneDay, staffWorkspace, startService } from "./support/harness.ts";
import { openStream } from "./support/sse.ts";

/** The fields every activity item has (orgName is added only for some commands). */
const ITEM_FIELDS = ["actorRole", "at", "block", "command", "status", "txId"];

test("ledger status reports the local mode and journal height without secrets", async (t) => {
  const { base } = await startService(t);
  const anonymous = client(base);
  const empty = await anonymous.call("/ledger/status");
  assert.equal(empty.status, 200);
  const { status: _http, checkedAt, ...rest } = empty;
  assert.equal(typeof checkedAt, "number");
  assert.deepEqual(rest, { mode: "local", network: "lotus-local-v2", height: 0, peers: [] });

  const { staff } = await staffWorkspace(base);
  const status = await anonymous.call("/ledger/status");
  const activity = await anonymous.call("/ledger/activity?limit=100");
  assert.equal(status.height, activity.items.length, "each committed command is one local block");
  assert.ok(status.height > 0);
  await staff.Manufacturer.command("registerLot", {
    name: "Status medicine",
    namespace: "NDC",
    code: "STATUS-1",
    lotNumber: "S-1",
    quantity: "10",
    expiry: inOneDay(),
  });
  assert.equal((await anonymous.call("/ledger/status")).height, status.height + 1);
});

test("ledger activity lists committed commands newest first with whitelisted fields", async (t) => {
  const { base } = await startService(t);
  const anonymous = client(base);
  assert.deepEqual((await anonymous.call("/ledger/activity")).items, []);
  const { staff } = await staffWorkspace(base);
  const payload = {
    name: "Activity medicine",
    namespace: "NDC",
    code: "ACT-1",
    lotNumber: "A-1",
    quantity: "10",
    expiry: inOneDay(),
  };
  const requestId = randomUUID();
  await staff.Manufacturer.command("registerLot", payload, requestId);
  await staff.Manufacturer.command("registerLot", payload, requestId);

  const { items } = await anonymous.call("/ledger/activity?limit=100");
  const blocks = items.map((item: { block: number }) => item.block);
  assert.deepEqual(
    blocks,
    [...blocks].sort((a, b) => b - a),
    "newest first",
  );
  assert.equal(new Set(blocks).size, blocks.length, "an idempotent retry is not a new block");
  const [latest] = items;
  assert.equal(latest.command, "registerLot");
  assert.equal(latest.actorRole, "manufacturer");
  assert.equal(latest.orgName, "Manufacturer");
  assert.equal(latest.status, "committed");
  assert.match(latest.txId, /^[0-9a-f]{64}$/);
  assert.notEqual(latest.txId, requestId, "request ids are not published");
  for (const item of items)
    for (const field of Object.keys(item))
      assert.ok([...ITEM_FIELDS, "orgName"].includes(field), field);
  assert.ok(
    items.some(
      (item: { command: string; actorRole: string }) =>
        item.command === "createOrganization" && item.actorRole === "operator",
    ),
  );

  assert.equal((await anonymous.call("/ledger/activity?limit=1")).items.length, 1);
  assert.equal((await anonymous.call("/ledger/activity?limit=0")).items.length, 1);
  assert.equal(
    (await anonymous.call("/ledger/activity?limit=nope")).items.length,
    Math.min(items.length, 25),
  );
});

test("ledger activity survives a restart because it is rebuilt from the journal", async (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), "lotus-api-restart-"));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const first = createApp({ dataDir, webDist: null });
  const operator = {
    id: "operator-1",
    role: "operator" as const,
    orgId: null,
    email: "op@example.test",
    name: "Op",
  };
  await first.ledger.recordActor({ ...operator, active: true });
  await first.ledger.run(
    operator,
    "createOrganization",
    { name: "Restart org", type: "pharmacy", region: 1, facility: "Main" },
    randomUUID(),
  );
  const before = first.ledger.activity.recent(10);
  await first.close();
  const second = createApp({ dataDir, webDist: null });
  t.after(() => second.close());
  assert.deepEqual(second.ledger.activity.recent(10), before);
  assert.equal(await second.ledger.height(), 1);
});

test("ledger stream sends status, live activity and heartbeats, and releases closed clients", async (t) => {
  const { base, service } = await startService(t, { heartbeatMs: 50 });
  const { staff } = await staffWorkspace(base);
  const height = await service.ledger.height();
  const stream = await openStream(`${base}/api/ledger/stream`);
  assert.equal(stream.response.headers.get("content-type"), "text/event-stream; charset=utf-8");
  assert.equal(stream.response.headers.get("cache-control"), "no-store");
  const initial = await stream.next((event) => event.event === "status");
  assert.equal(JSON.parse(initial.data!).height, height);
  assert.ok(
    await stream.next(
      (event) => event.event === "comment" && event.comment!.startsWith("heartbeat"),
    ),
  );

  await staff.Manufacturer.command("registerLot", {
    name: "Streamed medicine",
    namespace: "NDC",
    code: "SSE-1",
    lotNumber: "SSE-1",
    quantity: "10",
    expiry: inOneDay(),
  });
  const activity = await stream.next((event) => event.event === "activity");
  const item = JSON.parse(activity.data!);
  assert.equal(item.command, "registerLot");
  assert.equal(item.block, height + 1);
  assert.equal(activity.id, String(height + 1));
  assert.deepEqual(Object.keys(item).sort(), [...ITEM_FIELDS, "orgName"].sort());
  const updated = await stream.next((event) => event.event === "status");
  assert.equal(JSON.parse(updated.data!).height, height + 1);

  assert.equal(service.stream.size, 1);
  stream.close();
  for (let i = 0; i < 50 && service.stream.size; i++) await delay(10);
  assert.equal(service.stream.size, 0, "a disconnected client is cleaned up");

  const resumed = await openStream(`${base}/api/ledger/stream`, {
    "Last-Event-ID": String(height),
  });
  t.after(() => resumed.close());
  const replayed = await resumed.next((event) => event.event === "activity");
  assert.equal(JSON.parse(replayed.data!).block, height + 1);
});

test("activity items copy only whitelisted fields and hide organizations for patient commands", () => {
  const smuggled = {
    txId: "tx-1",
    block: 7,
    command: "dispense",
    actorRole: "pharmacy",
    orgName: "Small-town pharmacy",
    at: 1_700_000_000_000,
    commitment: "123456789",
    permitId: "permit-1",
    payload: { permitSecret: "secret" },
  };
  const item = toActivityItem(smuggled);
  assert.deepEqual(item, {
    txId: "tx-1",
    block: 7,
    command: "dispense",
    actorRole: "pharmacy",
    at: 1_700_000_000_000,
    status: "committed",
  });
  assert.equal(
    toActivityItem({ ...smuggled, command: "registerLot" })?.orgName,
    "Small-town pharmacy",
  );
  assert.equal(toActivityItem({ ...smuggled, actorRole: "patient-42" })?.actorRole, "unknown");
  assert.equal(toActivityItem({ ...smuggled, command: "dispense; drop" }), null);
  assert.equal(toActivityItem({ ...smuggled, block: -1 }), null);
});

test("Fabric commit events map to the same whitelisted activity shape", async () => {
  const attribution = async () => ({ actorRole: "pharmacy", orgName: "Pharmacy A", at: 1000 });
  const payload = {
    requestId: "request-1",
    command: "dispense",
    events: [{ type: "Dispensed", lotId: "lot-1", commitment: "999", permitId: "permit-9" }],
  };
  const fromGateway = await activityFromCommit({ txId: "abc123", block: 42, payload }, attribution);
  assert.deepEqual(fromGateway, {
    txId: "abc123",
    block: 42,
    command: "dispense",
    actorRole: "pharmacy",
    at: 1000,
    status: "committed",
  });

  const fromFireFly = await activityFromFireFly(
    {
      id: "event-1",
      name: "LotusCommitted",
      timestamp: "2026-01-01T00:00:00.000Z",
      output: { ...payload, command: "recall" },
      info: { blockNumber: "43", transactionId: "def456", payload: "raw" },
    },
    attribution,
  );
  assert.deepEqual(fromFireFly, {
    txId: "def456",
    block: 43,
    command: "recall",
    actorRole: "pharmacy",
    orgName: "Pharmacy A",
    at: Date.parse("2026-01-01T00:00:00.000Z"),
    status: "committed",
  });
  assert.equal(
    await activityFromFireFly(
      { id: "x", name: "Other", info: { blockNumber: 1, transactionId: "t" } },
      attribution,
    ),
    null,
  );
  const serialized = JSON.stringify([fromGateway, fromFireFly]);
  for (const leaked of ["999", "permit-9", "request-1", "lot-1"])
    assert.ok(!serialized.includes(leaked), leaked);
});

test("a later poll fills in who sent a commit that was indexed first", () => {
  const log = new ActivityLog();
  const commit = { txId: "t1", block: 1, command: "registerLot", at: 1 };
  assert.equal(log.record(toActivityItem(commit)!), true);
  assert.equal(log.recent(1)[0]!.actorRole, "unknown");
  assert.equal(log.record(toActivityItem({ ...commit, actorRole: "manufacturer" })!), false);
  assert.equal(log.recent(1)[0]!.actorRole, "manufacturer");
  assert.equal(log.recent(10).length, 1);
});
