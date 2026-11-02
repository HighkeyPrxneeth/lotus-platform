import * as snarkjs from "snarkjs";
import { FIELD, signal, topic } from "../crypto.ts";
import { fail } from "../errors.ts";
import { nullifierKey, rootKey } from "../keys.ts";
import { requireLot } from "../lookups.ts";
import type { AdverseEventReport, Recall, RootRecord, SignalAction } from "../model.ts";
import {
  FIELD_DECIMAL,
  HEX_DIGEST,
  matches,
  requireRole,
  text,
  wholeNumber,
} from "../validation.ts";
import type { CommandContext, CommandResult } from "./context.ts";

type SignalKind = "ack" | "report";

/** Anonymous recall acknowledgement: action 1, 2 or 3, at most once per patient per recall. */
export const acknowledge = (context: CommandContext): Promise<CommandResult> =>
  consumeSignal(context, "ack");

/** Anonymous encrypted side-effect report: severity 1–5, at most once per patient per lot. */
export const report = (context: CommandContext): Promise<CommandResult> =>
  consumeSignal(context, "report");

/**
 * Accepts a Groth16 membership proof submitted through the anonymous relay. The proof shows that
 * the sender knows the secret behind some commitment in a committed root of the lot, without
 * revealing which one. Its public signals are, in order:
 *
 *   root               a committed root of the lot's tree segment
 *   nullifierHash      Poseidon(secret, externalNullifier): stored so a patient can't repeat
 *   externalNullifier  topic(network, kind, recall id or lot id)
 *   signalHash         signal(kind, action or severity, report digest): binds the content
 */
async function consumeSignal(
  { tx, actor, payload: p, options, now, requestId }: CommandContext,
  kind: SignalKind,
): Promise<CommandResult> {
  requireRole(actor, "relay");
  const recall = kind === "ack" ? await tx.get<Recall>(`recall:${p.recallId}`) : null;
  if (kind === "ack") fail(recall, "RECALL_NOT_FOUND", "Recall does not exist.");
  const lot = await requireLot(tx, recall ? recall.lotId : p.lotId);
  const segment = wholeNumber(p.segment || 0);
  const root = await tx.get<RootRecord>(rootKey(lot.id, segment, p.root));
  fail(root, "UNKNOWN_ROOT", "This proof references an uncommitted lot root.");
  // Enforced here rather than in the app, so a modified client can't send a weak proof. Seals that
  // land after a recall are fine: dispensing stopped, so they only add fills the recall covers.
  fail(
    root.size >= options.anonymityFloor,
    "ANONYMITY_FLOOR",
    `This lot has too few records to respond anonymously (${options.anonymityFloor} needed).`,
  );
  const value = wholeNumber(kind === "ack" ? p.action : p.severity);
  fail(
    kind === "ack" ? [1, 2, 3].includes(value) : value >= 1 && value <= 5,
    "INVALID_SIGNAL",
    "Choose a valid action or severity.",
  );
  const nullifierText = String(p.nullifierHash);
  fail(
    FIELD_DECIMAL.test(nullifierText) && BigInt(nullifierText) < FIELD,
    "INVALID_PROOF",
    "Invalid nullifier.",
  );
  const externalNullifier = topic(options.network, kind, recall ? recall.id : lot.id);
  const reportDigest =
    kind === "report" && typeof p.reportDigest === "string" ? p.reportDigest : "";
  const signalHash = signal(kind, value, reportDigest);
  if (kind === "report")
    fail(
      matches(p.reportDigest, HEX_DIGEST),
      "INVALID_REPORT",
      "An encrypted report digest is required.",
    );
  const usedKey = nullifierKey(options.network, kind, nullifierText);
  fail(
    !(await tx.get(usedKey)),
    "ALREADY_SUBMITTED",
    "This anonymous signal was already accepted.",
    409,
  );
  let valid = false;
  try {
    valid = await snarkjs.groth16.verify(
      options.verificationKey,
      [String(p.root), nullifierText, externalNullifier, signalHash],
      p.proof,
    );
  } catch {
    // snarkjs throws on structurally malformed proofs; those are simply invalid.
  }
  fail(valid, "INVALID_PROOF", "Membership proof could not be verified.");
  tx.put(usedKey, { id: requestId });

  if (recall) {
    recall.acks++;
    recall.actions[value as SignalAction]++;
    tx.put(`recall:${recall.id}`, recall);
    tx.event("RecallAcknowledged", { recallId: recall.id });
    return { accepted: true, recallId: recall.id };
  }

  const alreadyRaised = lot.safetySignal;
  lot.reportCount++;
  lot.severitySum += value;
  lot.safetySignal = lot.reportCount >= options.signalThreshold;
  if (!alreadyRaised && lot.safetySignal)
    tx.event("SafetySignal", {
      lotId: lot.id,
      reports: lot.reportCount,
      averageSeverityX100: Math.floor((lot.severitySum * 100) / lot.reportCount),
    });
  const adverseEvent: AdverseEventReport = {
    id: requestId,
    lotId: lot.id,
    severity: value,
    documentId: text(p.documentId, "Encrypted report object"),
    digest: reportDigest,
    at: now,
  };
  tx.put(`report:${requestId}`, adverseEvent);
  tx.put(`lot:${lot.id}`, lot);
  tx.event("AdverseEventReported", { lotId: lot.id });
  return { accepted: true, reportId: adverseEvent.id };
}
