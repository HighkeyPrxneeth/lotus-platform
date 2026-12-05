// A2: can someone who saw a patient at the counter match the visit to a dispense on the ledger?
import type { AttackResult } from "../result.ts";
import { poisson, prng, round } from "../stats.ts";

/**
 * Seconds from a pharmacy submitting a dispense to it appearing in a committed Fabric block: the
 * orderer's 1 s batch timeout plus endorsement and validation.
 */
const COMMIT_DELAY_SECONDS = 2;
const OPENING_HOURS = 8;
const MATCH_WINDOW_SECONDS = 30;
const TRIALS = 400;

interface TimingRow {
  dispensesPerHour: number;
  batchSeconds: number;
  medianAnonymitySet: number;
  shareUniquelyIdentified: number;
}

/**
 * A2 · Timing correlation at the counter.
 *
 * The observer sees the patient served at pharmacy P at time t, then watches the ledger's
 * transaction stream (as any channel member or the public activity feed can) for dispense
 * transactions from P within ±30 s of that visit. The anonymity set is the number of candidate
 * dispenses; a set of one pins the patient to a commitment. The control measured is the
 * pharmacy queueing dispenses and submitting them together with `dispenseBatch` every
 * `batchSeconds`.
 */
export function timing({ seed = 3 } = {}): AttackResult {
  const random = prng(seed);
  const rows: TimingRow[] = [];
  for (const dispensesPerHour of [4, 20, 60]) {
    for (const batchSeconds of [0, 900, 3600]) {
      /** When a dispense served at `servedAt` shows up on the ledger, with or without batching. */
      const committedAt = (servedAt: number) =>
        batchSeconds
          ? Math.ceil(servedAt / batchSeconds) * batchSeconds + COMMIT_DELAY_SECONDS
          : servedAt + COMMIT_DELAY_SECONDS;
      const anonymitySets: number[] = [];
      for (let trial = 0; trial < TRIALS; trial++) {
        // One simulated opening day: a Poisson number of other patients each minute, at random
        // seconds, plus the victim the observer watched.
        const servedTimes: number[] = [];
        for (let minuteStart = 0; minuteStart < OPENING_HOURS * 3600; minuteStart += 60)
          for (let k = poisson(random, dispensesPerHour / 60); k > 0; k--)
            servedTimes.push(minuteStart + random() * 60);
        const victim = random() * OPENING_HOURS * 3600;
        servedTimes.push(victim);
        const victimCommit = committedAt(victim);
        anonymitySets.push(
          servedTimes
            .map(committedAt)
            .filter((at) => Math.abs(at - victimCommit) <= MATCH_WINDOW_SECONDS).length,
        );
      }
      anonymitySets.sort((a, b) => a - b);
      rows.push({
        dispensesPerHour,
        batchSeconds,
        medianAnonymitySet: anonymitySets[Math.floor(anonymitySets.length / 2)]!,
        shareUniquelyIdentified: round(
          anonymitySets.filter((size) => size === 1).length / anonymitySets.length,
          3,
        ),
      });
    }
  }

  const share = (rate: number, batch: number) =>
    rows.find((row) => row.dispensesPerHour === rate && row.batchSeconds === batch)!
      .shareUniquelyIdentified;
  const percent = (value: number) => `${Math.round(value * 100)}%`;
  return {
    id: "A2",
    name: "Timing correlation at the counter",
    scenario:
      "An observer who saw the patient at the counter matches the visit to the pharmacy's next dispense transaction on the ledger, and so to its commitment.",
    outcome: "residual-risk",
    finding: `At a quiet pharmacy (4 dispenses/hour) ${percent(share(4, 0))} of dispenses are unique when submitted immediately; submitting with dispenseBatch every 15 minutes brings that to ${percent(share(4, 900))} and hourly to ${percent(share(4, 3600))}. From 20 dispenses/hour, 15-minute batches reach ${percent(share(20, 900))}.`,
    metrics: {
      trialsPerCell: TRIALS,
      matchWindowSeconds: MATCH_WINDOW_SECONDS,
      commitDelaySeconds: COMMIT_DELAY_SECONDS,
      rows,
    },
  };
}
