/** Canonical JSON and the topic and signal hashes that proofs and the ledger must agree on. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { canonical, FIELD, signal, topic } from "../src/crypto.ts";

test("canonical JSON sorts keys at every depth", () => {
  assert.equal(
    canonical({ b: 1, a: [{ d: null, c: "x" }, 2], e: { g: true, f: "y" } }),
    '{"a":[{"c":"x","d":null},2],"b":1,"e":{"f":"y","g":true}}',
  );
  assert.equal(canonical({ y: 1, x: 2 }), canonical({ x: 2, y: 1 }));
});

test("topics and signals are deterministic field elements", () => {
  const ack = topic("lotus-test", "ack", "recall-1");
  assert.equal(ack, topic("lotus-test", "ack", "recall-1"));
  assert.notEqual(ack, topic("other-network", "ack", "recall-1"), "scoped to the network");
  assert.notEqual(ack, topic("lotus-test", "report", "recall-1"), "scoped to the kind");
  assert.ok(BigInt(ack) < FIELD);
  const report = signal("report", 3, "a".repeat(64));
  assert.notEqual(report, signal("report", 4, "a".repeat(64)));
  assert.notEqual(report, signal("report", 3, "b".repeat(64)));
  assert.equal(signal("ack", 1), signal("ack", 1, ""));
  assert.ok(BigInt(report) < FIELD);
});
