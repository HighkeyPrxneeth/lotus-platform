import { fail } from "../errors.ts";
import { ownedDocument, requireLot } from "../lookups.ts";
import type { Recall } from "../model.ts";
import { requireRole, text, wholeNumber } from "../validation.ts";
import type { CommandContext, CommandResult } from "./context.ts";

/**
 * A regulator's recall is immutable and blocks further dispensing of the lot. `cutoffRecords`
 * freezes how many dispenses it covers; acknowledgements must prove against a root committed
 * no later than `issuedAt`.
 */
export async function recall({
  tx,
  actor,
  payload: p,
  requestId,
  now,
}: CommandContext): Promise<CommandResult> {
  requireRole(actor, "regulator");
  const lot = await requireLot(tx, p.lotId);
  fail(!lot.recallId, "ALREADY_RECALLED", "An immutable recall already exists for this lot.", 409);
  fail(
    [1, 2, 3].includes(wholeNumber(p.classification)),
    "INVALID_CLASSIFICATION",
    "Choose Class I, II or III.",
  );
  const notice = await ownedDocument(tx, p.documentId, actor);
  const issued: Recall = {
    id: requestId,
    lotId: lot.id,
    classification: Number(p.classification),
    reason: text(p.reason, "Recall reason", 2000),
    instructions: text(p.instructions, "Patient instructions", 2000),
    fromSignal: p.fromSignal === true,
    documentId: notice?.id || null,
    regulatorId: actor.orgId,
    issuedAt: now,
    cutoffRecords: lot.dispenseRecords,
    acks: 0,
    actions: { 1: 0, 2: 0, 3: 0 },
  };
  lot.recallId = issued.id;
  tx.put(`lot:${lot.id}`, lot);
  tx.put(`recall:${issued.id}`, issued);
  tx.event("RecallIssued", { recallId: issued.id, lotId: lot.id });
  return { recall: issued };
}
