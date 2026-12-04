/**
 * Anonymous signals from patients: recall acknowledgements and adverse-event reports. Each one
 * carries a zero-knowledge proof that the sender received the lot, without saying who they are,
 * and arrives through the anonymous relay.
 */
import * as snarkjs from "snarkjs";
import { FIELD, signal, topic } from "../crypto.ts";
import { fail } from "../errors.ts";
import { nullifierKey, rootKey } from "../keys.ts";
import { requireLot } from "../lookups.ts";
import type { AdverseEventReport, Lot, Recall, RootRecord, SignalAction } from "../model.ts";
import type { WorkingState } from "../state.ts";
import {
  FIELD_DECIMAL,
  HEX_DIGEST,
  matches,
  requireRole,
  text,
  wholeNumber,
  type Payload,
} from "../validation.ts";
import type { CommandContext, CommandResult } from "./context.ts";

type SignalKind = "ack" | "report";

/** Anonymous recall acknowledgement: action 1, 2 or 3, at most once per patient per recall. */
export const acknowledge = (context: CommandContext): Promise<CommandResult> =>
  consumeSignal(context, "ack");

/** Anonymous encrypted side-effect report: severity 1 to 5, at most once per patient per lot. */
export const report = (context: CommandContext): Promise<CommandResult> =>
  consumeSignal(context, "report");

/**
 * Accepts a Groth16 membership proof submitted through the anonymous relay. Groth16 is the
 * zero-knowledge proof system in use: a short proof that a computation was done correctly,
 * checked without seeing its private inputs. This proof shows that the sender knows the secret
 * behind some commitment under a committed root of the lot's tree, without revealing which one.
 * Its public signals are, in order:
 *
 *   root               a committed root of the lot's tree segment
 *   nullifierHash      Poseidon(secret, externalNullifier): stored so a patient can't repeat
 *   externalNullifier  topic(network, kind, recall id or lot id)
 *   signalHash         signal(kind, action or severity, report digest): binds the content
 *
 * A nullifier is a one-time tag: the same patient on the same topic always produces the same
 * one, so a stored nullifier stops the signal being counted twice. The external nullifier is
 * the circuit's name for what crypto.ts calls the topic; they are the same value.
 */
async function consumeSignal(context: CommandContext, kind: SignalKind): Promise<CommandResult> {
  const { state, actor, payload, options, requestId } = context;
  requireRole(actor, "relay");

  // 1. What the signal is about: a recall for acknowledgements, a lot for reports.
  const recall = kind === "ack" ? await requireRecall(state, payload.recallId) : null;
  const lot = await requireLot(state, recall ? recall.lotId : payload.lotId);

  // 2. The root the proof was made against, and the anonymity floor.
  await requireCommittedRoot(state, lot.id, payload, options.anonymityFloor);

  // 3. The content, and the public signals the proof must match.
  const value = signalValue(kind, payload);
  const nullifierHash = requireNullifierHash(payload.nullifierHash);
  const externalNullifier = topic(options.network, kind, recall ? recall.id : lot.id);
  const reportDigest =
    kind === "report" && typeof payload.reportDigest === "string" ? payload.reportDigest : "";
  const signalHash = signal(kind, value, reportDigest);
  if (kind === "report")
    fail(
      matches(payload.reportDigest, HEX_DIGEST),
      "INVALID_REPORT",
      "An encrypted report digest is required.",
    );

  // 4. The nullifier: one signal per patient per topic.
  const usedKey = await requireUnusedNullifier(state, options.network, kind, nullifierHash);

  // 5. The proof itself, then the nullifier is spent in the same transaction.
  await requireValidProof(
    options.verificationKey,
    [String(payload.root), nullifierHash, externalNullifier, signalHash],
    payload.proof,
  );
  state.put(usedKey, { id: requestId });

  // 6. Count the signal.
  if (recall) return applyAcknowledgement(state, recall, value);
  return applyReport(context, lot, value, reportDigest);
}

async function requireRecall(state: WorkingState, recallId: unknown): Promise<Recall> {
  const recall = await state.get<Recall>(`recall:${recallId}`);
  fail(recall, "RECALL_NOT_FOUND", "Recall does not exist.");
  return recall;
}

/**
 * The proof's root must be one the ledger recorded for this lot (at a seal), and the tree must
 * have held at least `anonymityFloor` fills then, so the sender hides in a large enough crowd.
 */
async function requireCommittedRoot(
  state: WorkingState,
  lotId: string,
  payload: Payload,
  anonymityFloor: number,
): Promise<void> {
  const segment = wholeNumber(payload.segment || 0);
  const root = await state.get<RootRecord>(rootKey(lotId, segment, payload.root));
  fail(root, "UNKNOWN_ROOT", "This proof references an uncommitted lot root.");
  // Enforced here rather than in the app, so a modified client can't send a weak proof. Seals that
  // land after a recall are fine: dispensing stopped, so they only add fills the recall covers.
  fail(
    root.size >= anonymityFloor,
    "ANONYMITY_FLOOR",
    `This lot has too few records to respond anonymously (${anonymityFloor} needed).`,
  );
}

/** The action (1 to 3) of an acknowledgement, or the severity (1 to 5) of a report. */
function signalValue(kind: SignalKind, payload: Payload): number {
  const value = wholeNumber(kind === "ack" ? payload.action : payload.severity);
  const inRange = kind === "ack" ? [1, 2, 3].includes(value) : value >= 1 && value <= 5;
  fail(inRange, "INVALID_SIGNAL", "Choose a valid action or severity.");
  return value;
}

/** The nullifier as a decimal string; it must be a number below the BN254 field order. */
function requireNullifierHash(value: unknown): string {
  const nullifierHash = String(value);
  fail(
    FIELD_DECIMAL.test(nullifierHash) && BigInt(nullifierHash) < FIELD,
    "INVALID_PROOF",
    "Invalid nullifier.",
  );
  return nullifierHash;
}

/** Refuses a nullifier already spent on this network for this kind; returns its ledger key. */
async function requireUnusedNullifier(
  state: WorkingState,
  network: string,
  kind: SignalKind,
  nullifierHash: string,
): Promise<string> {
  const usedKey = nullifierKey(network, kind, nullifierHash);
  fail(
    !(await state.get(usedKey)),
    "ALREADY_SUBMITTED",
    "This anonymous signal was already accepted.",
    409,
  );
  return usedKey;
}

async function requireValidProof(
  verificationKey: unknown,
  publicSignals: string[],
  proof: unknown,
): Promise<void> {
  let valid = false;
  try {
    valid = await snarkjs.groth16.verify(verificationKey, publicSignals, proof);
  } catch {
    // snarkjs throws on structurally malformed proofs; those are simply invalid.
  }
  fail(valid, "INVALID_PROOF", "Membership proof could not be verified.");
}

function applyAcknowledgement(state: WorkingState, recall: Recall, action: number): CommandResult {
  recall.acks++;
  recall.actions[action as SignalAction]++;
  state.put(`recall:${recall.id}`, recall);
  state.event("RecallAcknowledged", { recallId: recall.id });
  return { accepted: true, recallId: recall.id };
}

/**
 * Stores the report and updates the lot's totals. When the count first reaches the network's
 * threshold, a SafetySignal event tells regulators the lot needs a look.
 */
function applyReport(
  { state, payload, options, now, requestId }: CommandContext,
  lot: Lot,
  severity: number,
  reportDigest: string,
): CommandResult {
  const alreadyRaised = lot.safetySignal;
  lot.reportCount++;
  lot.severitySum += severity;
  lot.safetySignal = lot.reportCount >= options.signalThreshold;
  if (!alreadyRaised && lot.safetySignal)
    state.event("SafetySignal", {
      lotId: lot.id,
      reports: lot.reportCount,
      // Average severity times 100, rounded down, so the event carries a whole number.
      averageSeverityX100: Math.floor((lot.severitySum * 100) / lot.reportCount),
    });
  const adverseEvent: AdverseEventReport = {
    id: requestId,
    lotId: lot.id,
    severity,
    documentId: text(payload.documentId, "Encrypted report object"),
    digest: reportDigest,
    at: now,
  };
  state.put(`report:${requestId}`, adverseEvent);
  state.put(`lot:${lot.id}`, lot);
  state.event("AdverseEventReported", { lotId: lot.id });
  return { accepted: true, reportId: adverseEvent.id };
}
