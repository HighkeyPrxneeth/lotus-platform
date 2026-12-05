// A1: can someone reading the ledger tell that two dispenses went to the same patient?
import { commitmentAt } from "@lotus/zk";
import type { AttackResult } from "../result.ts";
import { ksTest, mean, popcount, round, seededSecret } from "../stats.ts";

/**
 * A1 · A passive ledger observer tries to link two dispenses to the same patient.
 *
 * Distinguisher: Hamming distance (the number of differing bits) between two public commitments.
 * If commitments from one patient were related, same-patient pairs would have a different
 * distance distribution from different-patient pairs (which a KS test, see stats.ts, detects),
 * and a threshold on the distance would beat guessing.
 */
export function linkability({ patients = 2000 } = {}): AttackResult {
  const samePatient: number[] = [];
  const differentPatients: number[] = [];
  const secrets = Array.from({ length: patients }, (_, i) => seededSecret(`A1:patient:${i}`));
  // Each patient's first two commitments, against the next patient's first one.
  for (let i = 0; i < patients; i++) {
    const first = commitmentAt(secrets[i]!, 0);
    const second = commitmentAt(secrets[i]!, 1);
    const stranger = commitmentAt(secrets[(i + 1) % patients]!, 0);
    samePatient.push(popcount(first ^ second));
    differentPatients.push(popcount(first ^ stranger));
  }

  const ks = ksTest(samePatient, differentPatients);
  // Best accuracy any distance threshold achieves when guessing "same patient" below it.
  let bestAccuracy = 0.5;
  for (let threshold = 100; threshold <= 160; threshold++) {
    const correct =
      samePatient.filter((distance) => distance <= threshold).length +
      differentPatients.filter((distance) => distance > threshold).length;
    const accuracy = correct / (2 * patients);
    // A threshold that is mostly wrong is as useful flipped, hence 1 - accuracy.
    bestAccuracy = Math.max(bestAccuracy, accuracy, 1 - accuracy);
  }

  const resisted = ks.p > 0.01 && bestAccuracy < 0.56;
  return {
    id: "A1",
    name: "Link two dispenses of one patient",
    scenario:
      "A passive observer with read access to the ledger compares Poseidon commitments to decide whether two dispenses went to the same patient.",
    outcome: resisted ? "resisted" : "investigate",
    finding: resisted
      ? `Same-patient and different-patient pairs are indistinguishable (KS p = ${ks.p.toFixed(2)}); the best classifier is ${(bestAccuracy * 100).toFixed(1)}% accurate against 50% for guessing.`
      : `Commitment distances differ between same-patient and different-patient pairs (KS p = ${ks.p.toFixed(3)}).`,
    metrics: {
      patients,
      meanHammingSamePatient: round(mean(samePatient), 2),
      meanHammingDifferentPatients: round(mean(differentPatients), 2),
      ksStatistic: round(ks.d, 4),
      ksPValue: round(ks.p, 3),
      bestClassifierAccuracy: round(bestAccuracy, 3),
    },
  };
}
