// The Merkle tree of one lot's dispenses, as a patient's device reconstructs it from public data. A
// Merkle tree hashes leaves in pairs, level by level, up to a single root, so a short path of
// sibling hashes proves that one leaf is in the tree.
import { poseidon2 } from "poseidon-lite";
import type { FieldInput } from "./field.ts";

/** Maximum tree depth; equals the MAX_DEPTH parameter of circuits/lotus_membership.circom. */
export const MAX_DEPTH = 16;

export interface MerklePath {
  /** Sibling per real level, padded with zeros to MAX_DEPTH. */
  pathElements: bigint[];
  /** 1 where the node is a right child, padded with zeros to MAX_DEPTH. */
  pathIndices: number[];
  /** How many entries of the path are real. */
  depth: number;
  root: bigint;
}

/**
 * Merkle tree over Poseidon where a node without a right sibling is carried up unchanged instead
 * of being hashed with padding (a "lean" incremental tree). Rebuilt from a lot segment's public
 * leaves (ordered by leafIndex), it reproduces the root the ledger records at each seal, and
 * yields the path a membership proof needs.
 */
export class LotMerkleTree {
  leaves: bigint[];
  layers: bigint[][] = [];

  constructor(leaves: readonly FieldInput[] = []) {
    this.leaves = leaves.map((leaf) => BigInt(leaf));
    this.#recompute();
  }

  insert(leaf: FieldInput): void {
    this.leaves.push(BigInt(leaf));
    this.#recompute();
  }

  /** Recomputes every level from the leaves up. */
  #recompute(): void {
    this.layers = [this.leaves];
    let current = this.leaves;
    while (current.length > 1) {
      const next: bigint[] = [];
      for (let i = 0; i < current.length; i += 2) {
        const left = current[i]!;
        const right = current[i + 1];
        next.push(right !== undefined ? poseidon2([left, right]) : left);
      }
      this.layers.push(next);
      current = next;
    }
  }

  get depth(): number {
    return this.layers.length - 1;
  }

  get root(): bigint {
    return this.layers.at(-1)?.[0] ?? 0n;
  }

  /**
   * Compressed path: levels where the node has no sibling are skipped, exactly as the tree skips
   * hashing them. Padded to MAX_DEPTH for the circuit; `depth` says how many entries are real.
   */
  path(index: number): MerklePath {
    const siblings: bigint[] = [];
    const indices: number[] = [];
    let position = index;
    for (let level = 0; level < this.depth; level++) {
      const isRight = position & 1;
      const sibling = this.layers[level]![isRight ? position - 1 : position + 1];
      if (sibling !== undefined) {
        siblings.push(sibling);
        indices.push(isRight);
      }
      position >>= 1;
    }
    const depth = siblings.length;
    // The circuit takes exactly MAX_DEPTH path entries. A longer path can't be proved (the prover
    // would reject it with an obscure error), so it is refused here with a clear message. Ledger
    // segments hold at most 2^MAX_DEPTH leaves, so this only trips on a tree built from wrong input.
    if (depth > MAX_DEPTH)
      throw new Error(`This tree is ${depth} levels deep, deeper than the proof circuit supports.`);
    while (siblings.length < MAX_DEPTH) {
      siblings.push(0n);
      indices.push(0);
    }
    return { pathElements: siblings, pathIndices: indices, depth, root: this.root };
  }
}
