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
 * Lean incremental Merkle tree over Poseidon: a node without a right sibling is carried up
 * unchanged. Rebuilt from a lot segment's public leaves (ordered by leafIndex), it reproduces the
 * root the ledger records at each dispense, and yields the path a membership proof needs.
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

  #recompute(): void {
    this.layers = [this.leaves];
    let current = this.leaves;
    while (current.length > 1) {
      const next: bigint[] = [];
      for (let i = 0; i < current.length; i += 2) {
        const right = current[i + 1];
        next.push(right !== undefined ? poseidon2([current[i]!, right]) : current[i]!);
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
    while (siblings.length < MAX_DEPTH) {
      siblings.push(0n);
      indices.push(0);
    }
    return { pathElements: siblings, pathIndices: indices, depth, root: this.root };
  }
}
