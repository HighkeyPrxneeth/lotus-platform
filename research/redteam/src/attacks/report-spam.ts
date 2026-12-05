// A5: can one patient file several anonymous adverse-event reports for the same lot?
import { createHash } from "node:crypto";
import * as snarkjs from "snarkjs";
import { DomainError, type Lot } from "@lotus/domain";
import { signal, topic } from "@lotus/domain/crypto";
import { proveMembership } from "@lotus/zk";
import { artifacts, loadVerificationKey } from "@lotus/zk/artifacts";
import { NETWORK, RELAY, type PatientDispense, type RecalledLotWorld } from "../ledger.ts";
import type { AttackResult } from "../result.ts";

const verificationKey = loadVerificationKey();

interface Attempt {
  description: string;
  leafIndex: number;
  severity: number;
  nullifierHash: string;
  /** Whether the Groth16 proof verifies on its own, against the shipped verification key. */
  proofValid: boolean;
  /** "accepted", or the domain error code the ledger rejected the report with. */
  result: string;
}

/** An encrypted side-effect report as the patient app submits it through the anonymous relay. */
async function anonymousReport(
  world: RecalledLotWorld,
  dispense: PatientDispense,
  severity: number,
  text: string,
) {
  const reportDigest = createHash("sha256").update(text).digest("hex");
  const proved = await proveMembership({
    snarkjs,
    wasm: artifacts.wasm,
    zkey: artifacts.zkey,
    secret: dispense.secret,
    index: dispense.index,
    leaves: await world.ledger.leaves(world.lot.id),
    leafIndex: dispense.leafIndex,
    externalNullifier: topic(NETWORK, "report", world.lot.id),
    signalHash: signal("report", severity, reportDigest),
  });
  const payload = {
    lotId: world.lot.id,
    segment: 0,
    root: proved.root.toString(),
    nullifierHash: proved.nullifierHash.toString(),
    proof: proved.proof,
    severity,
    reportDigest,
    documentId: `encrypted-${reportDigest.slice(0, 12)}`,
  };
  const proofValid = await snarkjs.groth16.verify(
    verificationKey,
    proved.publicSignals,
    proved.proof,
  );
  return { payload, proofValid };
}

type ProvedReport = Awaited<ReturnType<typeof anonymousReport>>;

/** Submits a report as the relay; returns "accepted" or the domain error code that refused it. */
async function submitAsRelay(
  world: RecalledLotWorld,
  payload: Record<string, unknown>,
): Promise<string> {
  try {
    await world.ledger.submit(RELAY, "report", payload);
    return "accepted";
  } catch (error) {
    if (error instanceof DomainError) return error.code;
    throw error;
  }
}

/**
 * A5 · One patient files many adverse-event reports for one lot.
 *
 * The attacker received the recalled lot twice, so two commitments in the lot's tree are theirs.
 * They generate real Groth16 membership proofs for both and submit them as anonymous reports
 * through the relay, the second one with a higher severity, then replay the first. The nullifier
 * (a one-time tag) is Poseidon(secret, topic(network, "report", lot)), Poseidon being a hash
 * function built to be cheap inside proofs. It is the same whichever dispense the proof points
 * at, and the engine accepts it once. A different patient's report on the same lot
 * must still be accepted, showing the limit is per patient and not per lot.
 */
export async function reportSpam(
  world: RecalledLotWorld,
  attacker: bigint,
  otherPatient: bigint,
): Promise<AttackResult> {
  const attackerDispenses = world.dispenses.filter((dispense) => dispense.secret === attacker);
  const otherDispense = world.dispenses.find((dispense) => dispense.secret === otherPatient)!;
  const plan = [
    { description: "attacker, first dispense", dispense: attackerDispenses[0]!, severity: 3 },
    { description: "attacker, second dispense", dispense: attackerDispenses[1]!, severity: 5 },
    { description: "attacker, replay of the first report", dispense: null, severity: 3 },
    { description: "different patient, same lot", dispense: otherDispense, severity: 2 },
  ];

  const started = performance.now();
  const attempts: Attempt[] = [];
  let firstReport: ProvedReport | null = null;
  for (const planned of plan) {
    // A planned attempt without a dispense replays the first report exactly.
    const report: ProvedReport = planned.dispense
      ? await anonymousReport(world, planned.dispense, planned.severity, planned.description)
      : firstReport!;
    firstReport ??= report;
    attempts.push({
      description: planned.description,
      leafIndex: (planned.dispense ?? attackerDispenses[0]!).leafIndex,
      severity: planned.severity,
      nullifierHash: report.payload.nullifierHash,
      proofValid: report.proofValid,
      result: await submitAsRelay(world, report.payload),
    });
  }
  const elapsedMs = performance.now() - started;

  const lot = await world.ledger.repo.get<Lot>(`lot:${world.lot.id}`);
  const [first, second, replay, other] = attempts as [Attempt, Attempt, Attempt, Attempt];
  const resisted =
    attempts.every((attempt) => attempt.proofValid) &&
    first.result === "accepted" &&
    second.nullifierHash === first.nullifierHash &&
    second.result === "ALREADY_SUBMITTED" &&
    replay.result === "ALREADY_SUBMITTED" &&
    other.result === "accepted" &&
    lot?.reportCount === 2;

  return {
    id: "A5",
    name: "One patient files many reports",
    scenario:
      "A patient who received the lot twice submits a valid anonymous report for each dispense and replays one, to inflate the lot's report count and trigger a safety signal alone.",
    outcome: resisted ? "resisted" : "investigate",
    finding: resisted
      ? `Both of the attacker's proofs are valid Groth16 proofs but carry the same nullifier; the engine accepted the first and rejected the second and the replay with ALREADY_SUBMITTED, while another patient's report was accepted (lot report count ${lot?.reportCount}).`
      : `Unexpected results: ${attempts.map((attempt) => attempt.result).join(", ")}.`,
    metrics: {
      proofSystem: "Groth16 (snarkjs), shipped artifacts",
      attempts,
      lotReportCount: lot?.reportCount ?? null,
      safetySignalRaised: lot?.safetySignal ?? null,
      provingAndVerifyingMs: Math.round(elapsedMs),
    },
  };
}
