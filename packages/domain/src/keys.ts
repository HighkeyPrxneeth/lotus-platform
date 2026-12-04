/**
 * Builders for ledger keys that more than one file spells out, so every writer and reader agrees
 * on the exact format, plus the content hash used for ids and request fingerprints.
 */
import { createHash } from "node:crypto";
import { canonical } from "./crypto.ts";

/** SHA-256 hex of a string, or of the canonical JSON of any other value. */
export const contentHash = (value: unknown): string =>
  createHash("sha256")
    .update(typeof value === "string" ? value : canonical(value))
    .digest("hex");

export const stockKey = (lotId: string, orgId: string | null): string => `stock:${lotId}:${orgId}`;
/** One fill's commitment, waiting to be sealed. Unique per fill, so fills never collide. */
export const pendingKey = (lotId: string, commitment: unknown): string =>
  `pending:${lotId}:${commitment}`;
/** The stored frontier of one tree segment of a lot (see segments.ts). */
export const treeKey = (lotId: string, segment: number): string => `tree:${lotId}:${segment}`;
/** Marks `root` as a committed root of the segment: proofs may be made against it. */
export const rootKey = (lotId: string, segment: number, root: unknown): string =>
  `root:${lotId}:${segment}:${root}`;
/** Zero-padded so a prefix scan returns a segment's leaves in insertion order. */
export const leafKey = (lotId: string, segment: number, leafIndex: number): string =>
  `leaf:${lotId}:${segment}:${String(leafIndex).padStart(6, "0")}`;
/** A used nullifier (the one-time tag of an anonymous signal), per network and signal kind. */
export const nullifierKey = (network: string, kind: string, nullifierHash: unknown): string =>
  `nullifier:${network}:${kind}:${nullifierHash}`;
