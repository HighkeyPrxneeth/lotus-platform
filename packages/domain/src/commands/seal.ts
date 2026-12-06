// The seal command, the second phase of two-phase accumulation. Phase one: each dispense writes
// its commitment under a key of its own (`pending:`). Phase two: the relay seals named pending
// fills into the lot's Merkle tree and records the new root that proofs can be made against.
import { fail } from "../errors.ts";
import { leafKey, pendingKey, rootKey, treeKey } from "../keys.ts";
import { requireLot } from "../lookups.ts";
import type { Leaf, PendingLeaf, RootRecord, TreeSegment } from "../model.ts";
import { appendLeaf, emptySegment, SEGMENT_CAPACITY } from "../segments.ts";
import { FIELD_DECIMAL, requireRole } from "../validation.ts";
import type { CommandContext, CommandResult } from "./context.ts";

/** Most fills one seal may name; the relay sends larger backlogs in several seals. */
const MAX_SEAL = 200;

/** Orders decimal strings by their numeric value ("9" before "10"). */
const byNumericValue = (a: string, b: string): number => (BigInt(a) < BigInt(b) ? -1 : 1);

/** Up to 78 decimal digits, leading zeros allowed: the shape every named commitment must have. */
const DIGITS = /^[0-9]{1,78}$/;

/**
 * Folds pending fills into the lot's tree. The caller names the fills because a range scan would
 * be re-run when Fabric validates this transaction, and any fill arriving meanwhile would then
 * invalidate the seal. Named fills are read by key, so sealing and filling never conflict.
 *
 * Sealing a fill twice is harmless: one that is gone is skipped, so a stale list can be resent.
 * Fills enter in commitment order, which is random, so a leaf's position doesn't reveal when it
 * was dispensed.
 */
export async function seal({ state, actor, payload, now }: CommandContext): Promise<CommandResult> {
  requireRole(actor, "relay");
  const lot = await requireLot(state, payload.lotId);
  const commitments = payload.commitments;
  fail(
    Array.isArray(commitments) &&
      commitments.length > 0 &&
      commitments.length <= MAX_SEAL &&
      commitments.every((value) => typeof value === "string" && DIGITS.test(value)),
    "INVALID_SEAL",
    `A seal names between 1 and ${MAX_SEAL} commitments.`,
  );
  // A fill named twice is sealed once. A commitment not written plainly (a leading zero, say) is
  // never sealed: dispense refuses those, and one already stored on a ledger must not stop the rest
  // of the lot. Its pending entry is removed, or the sealer would name it again on every pass.
  const uniqueCommitments = [...new Set(commitments as string[])];
  for (const value of uniqueCommitments.filter((value) => !FIELD_DECIMAL.test(value))) {
    const key = pendingKey(lot.id, value);
    if (await state.get<PendingLeaf>(key)) state.delete(key);
  }
  const plainCommitments = uniqueCommitments.filter((value) => FIELD_DECIMAL.test(value));
  const ordered = plainCommitments.sort(byNumericValue);

  let segment = lot.currentSegment;
  let tree = (await state.get<TreeSegment>(treeKey(lot.id, segment))) || emptySegment();
  // Saves the segment's frontier and records its root as committed, so proofs may use it.
  const saveTreeAndRoot = () => {
    state.put(treeKey(lot.id, segment), tree);
    state.put(rootKey(lot.id, segment, tree.root), {
      at: now,
      size: tree.size,
    } satisfies RootRecord);
  };
  let sealed = 0;
  for (const commitment of ordered) {
    const key = pendingKey(lot.id, commitment);
    if (!(await state.get<PendingLeaf>(key))) continue;
    // A full segment is closed for good, and later fills start a fresh tree in the next one.
    if (tree.size >= SEGMENT_CAPACITY) {
      saveTreeAndRoot();
      segment++;
      lot.currentSegment = segment;
      state.put(`lot:${lot.id}`, lot);
      tree = emptySegment();
    }
    const leafIndex = appendLeaf(tree, BigInt(commitment));
    state.put(leafKey(lot.id, segment, leafIndex), {
      lotId: lot.id,
      commitment,
      leafIndex,
      segment,
    } satisfies Leaf);
    state.delete(key);
    sealed++;
  }
  // Nothing new was sealed (a stale list), so no tree or root is written. (The command itself is
  // still recorded, under its request id.)
  if (!sealed) return { sealed };
  saveTreeAndRoot();
  state.event("FillsSealed", { lotId: lot.id, sealed });
  return { sealed };
}
