import { fail } from "../errors.ts";
import { leafKey, pendingKey, rootKey, treeKey } from "../keys.ts";
import { requireLot } from "../lookups.ts";
import type { Leaf, PendingLeaf, RootRecord, TreeSegment } from "../model.ts";
import { appendLeaf, emptySegment, SEGMENT_CAPACITY } from "../segments.ts";
import { FIELD_DECIMAL, requireRole } from "../validation.ts";
import type { CommandContext, CommandResult } from "./context.ts";

const MAX_SEAL = 200;

/**
 * Folds pending fills into the lot's tree. The caller names the fills because a range scan would
 * be re-run when Fabric validates this transaction, and any fill arriving meanwhile would then
 * invalidate the seal. Named fills are read by key, so sealing and filling never conflict.
 *
 * Sealing a fill twice is harmless: one that is gone is skipped, so a stale list can be resent.
 * Fills enter in commitment order, which is random, so a leaf's position doesn't reveal when it
 * was dispensed.
 */
export async function seal({ tx, actor, payload: p, now }: CommandContext): Promise<CommandResult> {
  requireRole(actor, "relay");
  const lot = await requireLot(tx, p.lotId);
  const commitments = p.commitments;
  fail(
    Array.isArray(commitments) &&
      commitments.length > 0 &&
      commitments.length <= MAX_SEAL &&
      commitments.every((value) => typeof value === "string" && FIELD_DECIMAL.test(value)),
    "INVALID_SEAL",
    `A seal names between 1 and ${MAX_SEAL} commitments.`,
  );
  const ordered = [...new Set(commitments as string[])].sort((a, b) =>
    BigInt(a) < BigInt(b) ? -1 : 1,
  );

  let segment = lot.currentSegment;
  let tree = (await tx.get<TreeSegment>(treeKey(lot.id, segment))) || emptySegment();
  const finishSegment = () => {
    tx.put(treeKey(lot.id, segment), tree);
    tx.put(rootKey(lot.id, segment, tree.root), { at: now, size: tree.size } satisfies RootRecord);
  };
  let sealed = 0;
  for (const commitment of ordered) {
    const key = pendingKey(lot.id, commitment);
    if (!(await tx.get<PendingLeaf>(key))) continue;
    if (tree.size >= SEGMENT_CAPACITY) {
      finishSegment();
      segment++;
      lot.currentSegment = segment;
      tx.put(`lot:${lot.id}`, lot);
      tree = emptySegment();
    }
    const leafIndex = appendLeaf(tree, BigInt(commitment));
    tx.put(leafKey(lot.id, segment, leafIndex), {
      lotId: lot.id,
      commitment,
      leafIndex,
      segment,
    } satisfies Leaf);
    tx.delete(key);
    sealed++;
  }
  if (!sealed) return { sealed };
  finishSegment();
  tx.event("FillsSealed", { lotId: lot.id, sealed });
  return { sealed };
}
