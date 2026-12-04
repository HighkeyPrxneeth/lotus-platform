/**
 * Tests that every API route the web app calls is mounted, that unknown paths get a JSON 404,
 * and that responses carry security headers and compression.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { startService } from "./support/harness.ts";

/**
 * Every endpoint the web client relies on. A route that disappears answers with the
 * API's catch-all 404, which this test treats as a failure.
 */
const ROUTES: [method: string, path: string][] = [
  ["GET", "/api/session"],
  ["POST", "/api/setup"],
  ["POST", "/api/login"],
  ["POST", "/api/logout"],
  ["POST", "/api/invitations"],
  ["GET", "/api/invitations"],
  ["GET", "/api/invitations/unknown-token"],
  ["POST", "/api/join"],
  ["GET", "/api/workspace"],
  ["POST", "/api/commands"],
  ["POST", "/api/documents"],
  ["GET", "/api/documents/unknown-document"],
  ["PUT", "/api/drafts/a-draft"],
  ["GET", "/api/drafts/a-draft"],
  ["GET", "/api/receipts/a-receipt"],
  ["GET", "/api/reports/a-report"],
  ["GET", "/api/audit"],
  ["GET", "/api/integrations"],
  ["GET", "/api/imports"],
  ["POST", "/api/imports"],
  ["POST", "/api/imports/fetch"],
  ["GET", "/api/public/feed"],
  ["GET", "/api/public/verify?code=none&lot=none"],
  ["GET", "/api/public/safety-key"],
  ["POST", "/api/anonymous/upload"],
  ["POST", "/api/anonymous/report"],
  ["POST", "/api/anonymous/ack"],
  ["POST", "/api/sandbox/replay"],
  ["GET", "/api/ledger/status"],
  ["GET", "/api/ledger/activity"],
  ["GET", "/api/ledger/stream"],
];

/** Whether a response is the API's catch-all 404 for a path no router handles. */
const isCatchAll = (status: number, body: unknown) =>
  status === 404 &&
  JSON.stringify(body) ===
    JSON.stringify({ error: { code: "NOT_FOUND", message: "Endpoint not found." } });

test("every route in the HTTP contract is mounted", async (t) => {
  const { base } = await startService(t);
  for (const [method, path] of ROUTES) {
    const controller = new AbortController();
    const response = await fetch(base + path, {
      method,
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: method === "GET" ? undefined : "{}",
    });
    const isStream = response.headers.get("content-type")?.startsWith("text/event-stream");
    const body = isStream ? null : await response.json();
    controller.abort();
    assert.ok(!isCatchAll(response.status, body), `${method} ${path} is missing`);
  }
});

test("unknown API paths answer with the JSON catch-all, not the web app", async (t) => {
  const { base } = await startService(t);
  for (const [method, path] of [
    ["GET", "/api/does-not-exist"],
    ["POST", "/api/anonymous/other"],
    ["DELETE", "/api/session"],
  ] as const) {
    const response = await fetch(base + path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: method === "GET" ? undefined : "{}",
    });
    const body = (await response.json()) as { error: { code: string } };
    assert.equal(response.status, 404, `${method} ${path}`);
    assert.equal(body.error.code, "NOT_FOUND");
  }
});

test("responses carry the security headers", async (t) => {
  const { base } = await startService(t);
  const response = await fetch(`${base}/api/session`);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.match(response.headers.get("content-security-policy") ?? "", /frame-ancestors 'none'/);
  assert.equal(response.headers.get("x-powered-by"), null);
});

test("the public feed is compressed for clients that accept it", async (t) => {
  const { base } = await startService(t);
  const compressed = await fetch(`${base}/api/public/feed`, {
    headers: { "Accept-Encoding": "gzip" },
  });
  assert.equal(compressed.headers.get("content-encoding"), "gzip");
  assert.ok(Array.isArray(((await compressed.json()) as { lots: unknown[] }).lots));

  const plain = await fetch(`${base}/api/public/feed`, {
    headers: { "Accept-Encoding": "identity" },
  });
  assert.equal(plain.headers.get("content-encoding"), null);
  assert.ok(Array.isArray(((await plain.json()) as { lots: unknown[] }).lots));
});
