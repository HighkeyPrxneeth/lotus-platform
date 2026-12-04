/**
 * The ledger's side of each lot's Merkle tree. A Merkle tree hashes its leaves in pairs, then
 * hashes those results in pairs, and so on up to a single root; proving a leaf is in the tree
 * needs only the root and one sibling per level. The ledger keeps just enough of each tree (the
 * frontier) to add the next leaf and compute the new root.
 */
import { poseidon2 } from "poseidon-lite";
import type { TreeSegment } from "./model.ts";

/** Leaves per segment: 2^16, the deepest tree the membership circuit can prove against. */
export const SEGMENT_CAPACITY = 65536;

export const emptySegment = (): TreeSegment => ({ size: 0, depth: 0, side: [] });

/**
 * Whether the node on the way up from leaf `leafIndex` is a right child at `level` (otherwise it
 * is a left child). Level 0 is the leaf itself.
 *
 * Written in binary, the leaf index spells out the way down from the root: bit `level` is 0 for
 * a left child and 1 for a right child. For example leaf 6 is 110 in binary, so it is a left
 * child at level 0, and its ancestors are right children at levels 1 and 2. `leafIndex >> level`
 * shifts that bit to the end, and `& 1` keeps only it.
 */
const isRightChild = (leafIndex: number, level: number): boolean =>
  ((leafIndex >> level) & 1) === 1;

/**
 * Appends a commitment to a lean incremental Merkle tree and returns its leaf index. "Lean" means
 * a node without a right sibling is carried up unchanged instead of being hashed with a zero.
 * "Incremental" means leaves are only ever added at the end, which is what lets the ledger store
 * the frontier (`tree.side`) instead of every node.
 *
 * Nodes are combined with Poseidon, a hash function designed to be cheap inside zero-knowledge
 * circuits. The result is the same root as `LotMerkleTree` in @lotus/zk built from all leaves,
 * which is what patients prove membership against.
 */
export function appendLeaf(tree: TreeSegment, commitment: bigint): number {
  const leafIndex = tree.size;
  // A tree of depth d holds at most 2^d leaves. Leaves arrive one at a time, so when this one
  // does not fit, a single extra level is enough.
  const leafCount = leafIndex + 1;
  if (leafCount > 2 ** tree.depth) tree.depth++;

  // Walk from the new leaf up to the root, computing the node at each level.
  let node = commitment;
  for (let level = 0; level < tree.depth; level++) {
    if (isRightChild(leafIndex, level)) {
      // Its left sibling was saved in the frontier when it was the newest node: hash the pair.
      const leftSibling = BigInt(tree.side[level]!);
      node = poseidon2([leftSibling, node]);
    } else {
      // A left child with no right sibling yet. Save it for when one arrives, and carry it up.
      tree.side[level] = node.toString();
    }
  }
  tree.size++;
  // Keeping the root at the top of the frontier is what lets the tree grow: when the next leaf
  // needs one more level, this root becomes its left sibling at that level.
  tree.side[tree.depth] = node.toString();
  tree.root = node.toString();
  return leafIndex;
}
