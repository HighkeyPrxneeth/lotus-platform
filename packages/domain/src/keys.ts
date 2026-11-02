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
export const treeKey = (lotId: string, segment: number): string => `tree:${lotId}:${segment}`;
export const rootKey = (lotId: string, segment: number, root: unknown): string =>
  `root:${lotId}:${segment}:${root}`;
/** Zero-padded so a prefix scan returns a segment's leaves in insertion order. */
export const leafKey = (lotId: string, segment: number, leafIndex: number): string =>
  `leaf:${lotId}:${segment}:${String(leafIndex).padStart(6, "0")}`;
export const nullifierKey = (network: string, kind: string, nullifierHash: unknown): string =>
  `nullifier:${network}:${kind}:${nullifierHash}`;
