/** The ledger's frontier tree must give the same roots as the full tree a patient reconstructs. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { LotMerkleTree } from "@lotus/zk";
import { appendLeaf, emptySegment } from "../src/segments.ts";

test("the ledger's frontier tree matches the full tree patients reconstruct", () => {
  const segment = emptySegment();
  const full = new LotMerkleTree();
  for (let i = 0; i < 70; i++) {
    const leaf = BigInt(1000 + i * 7919);
    assert.equal(appendLeaf(segment, leaf), i);
    full.insert(leaf);
    assert.equal(segment.root, full.root.toString(), `after ${i + 1} leaves`);
    assert.equal(segment.depth, full.depth);
  }
  assert.equal(segment.size, 70);
  assert.equal(segment.side.length, segment.depth + 1);
});
