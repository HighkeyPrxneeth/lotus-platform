/** The recall command: a regulator recalls a lot. */
import { fail } from "../errors.ts";
import { ownedDocument, requireLot } from "../lookups.ts";
import type { Recall } from "../model.ts";
import { requireRole, text, wholeNumber } from "../validation.ts";
import type { CommandContext, CommandResult } from "./context.ts";

/**
 * A regulator's recall is immutable and blocks further dispensing of the lot. A fill that races
 * it read the lot record before the recall changed it, so Fabric rejects that fill when it
 * validates the block. The fills a recall covers are therefore final.
 */
export async function recall({
  state,
  actor,
  payload,
  requestId,
  now,
}: CommandContext): Promise<CommandResult> {
  requireRole(actor, "regulator");
  const lot = await requireLot(state, payload.lotId);
  fail(!lot.recallId, "ALREADY_RECALLED", "An immutable recall already exists for this lot.", 409);
  fail(
    [1, 2, 3].includes(wholeNumber(payload.classification)),
    "INVALID_CLASSIFICATION",
    "Choose Class I, II or III.",
  );
  const notice = await ownedDocument(state, payload.documentId, actor);
  const issued: Recall = {
    id: requestId,
    lotId: lot.id,
    classification: Number(payload.classification),
    reason: text(payload.reason, "Recall reason", 2000),
    instructions: text(payload.instructions, "Patient instructions", 2000),
    fromSignal: payload.fromSignal === true,
    documentId: notice?.id || null,
    regulatorId: actor.orgId,
    issuedAt: now,
    acks: 0,
    actions: { 1: 0, 2: 0, 3: 0 },
  };
  lot.recallId = issued.id;
  state.put(`lot:${lot.id}`, lot);
  state.put(`recall:${issued.id}`, issued);
  state.event("RecallIssued", { recallId: issued.id, lotId: lot.id });
  return { recall: issued };
}
