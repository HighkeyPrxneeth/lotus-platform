import { poseidon2 } from "poseidon-lite";
import type { TreeSegment } from "./model.ts";

/** Leaves per segment: 2^16, the deepest tree the membership circuit can prove against. */
export const SEGMENT_CAPACITY = 65536;

export const emptySegment = (): TreeSegment => ({ size: 0, depth: 0, side: [] });

/**
 * Appends a commitment to a lean incremental Merkle tree (a node without a right sibling is
 * carried up unchanged) while storing only the frontier: `side[level]` holds the last left node
 * seen at each level, and `side[depth]` the root. Produces the same root as `LotMerkleTree` in
 * @lotus/zk built from all leaves, which is what patients prove membership against.
 */
export function appendLeaf(tree: TreeSegment, commitment: bigint): number {
  const leafIndex = tree.size;
  if (2 ** tree.depth < leafIndex + 1) tree.depth++;
  let node = commitment;
  for (let level = 0; level < tree.depth; level++) {
    if ((leafIndex >> level) & 1) node = poseidon2([BigInt(tree.side[level]!), node]);
    else tree.side[level] = node.toString();
  }
  tree.size++;
  tree.side[tree.depth] = node.toString();
  tree.root = node.toString();
  return leafIndex;
}
