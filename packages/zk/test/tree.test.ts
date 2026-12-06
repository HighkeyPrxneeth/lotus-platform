// The lot Merkle tree: roots, paths, and lone nodes carried up unchanged.
import assert from "node:assert/strict";
import { test } from "node:test";
import { poseidon2 } from "poseidon-lite";
import { LotMerkleTree, MAX_DEPTH, type MerklePath } from "../src/index.ts";

/** Recomputes the root from a leaf and its compressed path, as the circuit does. */
function rootFromPath(leaf: bigint, { pathElements, pathIndices, depth }: MerklePath): bigint {
  let node = leaf;
  for (let level = 0; level < depth; level++)
    node = pathIndices[level]
      ? poseidon2([pathElements[level]!, node])
      : poseidon2([node, pathElements[level]!]);
  return node;
}

test("Merkle path recomputes the root", () => {
  const tree = new LotMerkleTree([1n, 2n, 3n]);
  const path = tree.path(2);
  assert.equal(path.pathElements.length, MAX_DEPTH);
  assert.equal(path.pathIndices.length, MAX_DEPTH);
  assert.equal(path.depth, 1, "leaf 2 has no right sibling, so only the level-1 sibling is real");
  assert.notEqual(path.root, 0n);
  assert.equal(rootFromPath(3n, path), tree.root);
});

test("every leaf's path recomputes the root for many tree sizes", () => {
  for (const size of [1, 2, 3, 5, 8, 13, 21]) {
    const leaves = Array.from({ length: size }, (_, i) => BigInt(i * 31 + 7));
    const tree = new LotMerkleTree(leaves);
    leaves.forEach((leaf, index) =>
      assert.equal(rootFromPath(leaf, tree.path(index)), tree.root, `size ${size}, leaf ${index}`),
    );
  }
});

test("a lone node is carried up unchanged", () => {
  assert.equal(new LotMerkleTree().root, 0n);
  assert.equal(new LotMerkleTree([42n]).root, 42n);
  assert.equal(new LotMerkleTree([42n]).depth, 0);
  assert.equal(new LotMerkleTree([1n, 2n, 3n]).root, poseidon2([poseidon2([1n, 2n]), 3n]));
});

test("inserting leaves matches building from the full list", () => {
  const incremental = new LotMerkleTree();
  for (const leaf of ["10", "20", "30", "40", "50"]) incremental.insert(leaf);
  assert.equal(incremental.root, new LotMerkleTree([10n, 20n, 30n, 40n, 50n]).root);
});

test("a path deeper than the circuit's MAX_DEPTH is refused instead of padded wrongly", () => {
  // A 17-level tree where leaf 0 has a sibling at every level. Hashing 2^16 + 1 real leaves would
  // take seconds, and path() reads only the layers, so they are written directly.
  const tree = new LotMerkleTree();
  tree.layers = Array.from({ length: MAX_DEPTH + 2 }, (_, level) =>
    level === MAX_DEPTH + 1 ? [1n] : [1n, 2n],
  );
  assert.throws(() => tree.path(0), /deeper than the proof circuit supports/);
});
