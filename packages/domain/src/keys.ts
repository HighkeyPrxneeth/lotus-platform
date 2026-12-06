// Builders for ledger keys that more than one file spells out, so every writer and reader agrees
// on the exact format, the content hash used for ids and request fingerprints, and the upper bound
// for scanning every key under a prefix.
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

/**
 * The smallest string that sorts after every string starting with `prefix`, or null when
 * there is none. Range scans use it as the top of a key range: key >= prefix AND key < bound.
 *
 * It counts in code points (whole characters), not in JavaScript's UTF-16 units, because
 * SQLite and Fabric's state database compare keys as UTF-8 bytes, and UTF-8 byte order is code
 * point order.
 * `[...prefix]` splits by code point, so a character JavaScript stores as two units (a
 * surrogate pair, such as an emoji) is one item, and is never cut in half.
 *
 * The bound is the prefix with its last character raised by one. Two edge cases:
 * - U+D800 to U+DFFF are reserved for surrogate halves and are not characters (UTF-8 cannot
 *   hold them), so after U+D7FF comes U+E000.
 * - U+10FFFF is the last character there is and cannot be raised, so it is dropped and the
 *   character before it is raised instead. If every character is U+10FFFF, or the prefix is
 *   empty, there is no bound.
 */
export function prefixUpperBound(prefix: string): string | null {
  const characters = [...prefix];
  while (characters.length > 0) {
    const lastCodePoint = characters.pop()!.codePointAt(0)!;
    if (lastCodePoint < 0x10ffff) {
      const nextCodePoint = lastCodePoint === 0xd7ff ? 0xe000 : lastCodePoint + 1;
      return characters.join("") + String.fromCodePoint(nextCodePoint);
    }
  }
  return null;
}
