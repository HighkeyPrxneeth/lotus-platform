/**
 * What a benchmark run sends. Rounds run in this order, so the second pair of feed and snapshot
 * rounds reads a ledger that the write rounds have grown.
 */
export const WORKERS = 4;
export const DEFAULT_SECONDS = 20;

/** Lots each worker cycles through in the pooled dispense rounds. */
const POOL_LOTS_PER_WORKER = 50;
const BATCH_FILLS = 25;

export type Kind =
  "public-feed" | "snapshot" | "recall-check" | "register-lot" | "dispense" | "dispense-batch";

/**
 * Which lots a dispense round touches:
 * - `shared`: one lot for all workers, each with its own pharmacy, stock record and permit
 * - `single`: one lot per worker
 * - `pool`: `POOL_LOTS_PER_WORKER` lots per worker, cycled round robin
 */
export type SlotSet = "shared" | "single" | "pool";

export type Rate = { tps: number } | { from: number; to: number };

export interface Round {
  label: string;
  kind: Kind;
  rate: Rate;
  description: string;
  txPerWorker: number;
  slots?: SlotSet;
  /** Fills per transaction; 1 except for `dispense-batch`. */
  fills: number;
  /** First commitment this round uses in each worker's list. */
  commitmentOffset: number;
  /** Repeats an earlier read round against the ledger the write rounds left behind. */
  grown?: boolean;
}

const fixed = (tps: number): Rate => ({ tps });
const ramp = (from: number, to: number): Rate => ({ from, to });
/** Caliper's linear rate interpolates the gap between transactions, so a ramp's mean is harmonic. */
const meanTps = (rate: Rate) => ("tps" in rate ? rate.tps : 2 / (1 / rate.from + 1 / rate.to));
export const rateLabel = (rate: Rate) =>
  "tps" in rate ? `${rate.tps}` : `${rate.from} to ${rate.to}`;

type RoundSpec = Omit<Round, "label" | "txPerWorker" | "commitmentOffset" | "fills">;

const TEMPLATE: RoundSpec[] = [
  ...[fixed(25), fixed(50), fixed(100), ramp(25, 200)].map((rate) => ({
    kind: "public-feed" as const,
    rate,
    description: "PublicFeed evaluate as the public reader",
  })),
  ...[fixed(10), fixed(25), fixed(50), ramp(10, 100)].map((rate) => ({
    kind: "snapshot" as const,
    rate,
    description: "Snapshot evaluate as a pharmacy",
  })),
  ...[fixed(200), fixed(400), fixed(800), ramp(200, 1600)].map((rate) => ({
    kind: "recall-check" as const,
    rate,
    description: "PublicObject evaluate of a lot, checking its recall status",
  })),
  ...[fixed(50), fixed(100), fixed(200), ramp(50, 400)].map((rate) => ({
    kind: "register-lot" as const,
    rate,
    description: "registerLot submit",
  })),
  ...[fixed(4), fixed(8)].map((rate) => ({
    kind: "dispense" as const,
    slots: "shared" as const,
    rate,
    description: "dispense on one lot shared by four pharmacies",
  })),
  ...[fixed(4), fixed(8)].map((rate) => ({
    kind: "dispense" as const,
    slots: "single" as const,
    rate,
    description: "dispense with one lot per worker",
  })),
  ...[fixed(25), fixed(50), fixed(100), ramp(25, 200)].map((rate) => ({
    kind: "dispense" as const,
    slots: "pool" as const,
    rate,
    description: `dispense across ${POOL_LOTS_PER_WORKER} lots per worker`,
  })),
  {
    kind: "dispense-batch",
    rate: fixed(2),
    description: `dispenseBatch of ${BATCH_FILLS} fills with one lot per worker`,
  },
  {
    kind: "public-feed",
    rate: fixed(1),
    grown: true,
    description: "PublicFeed evaluate after the write rounds",
  },
  {
    kind: "snapshot",
    rate: fixed(1),
    grown: true,
    description: "Snapshot evaluate after the write rounds",
  },
];

const isFill = (kind: Kind) => kind === "dispense" || kind === "dispense-batch";

function roundLabel({ kind, slots, rate, grown }: RoundSpec) {
  const parts = [kind, slots, grown && "grown", "tps" in rate ? `${rate.tps}tps` : "ramp"];
  return parts.filter(Boolean).join("-");
}

export function buildPlan(seconds: number): Round[] {
  let commitments = 0;
  return TEMPLATE.map((entry) => {
    const fills = entry.kind === "dispense-batch" ? BATCH_FILLS : 1;
    const txPerWorker = Math.max(1, Math.ceil((meanTps(entry.rate) * seconds) / WORKERS));
    const commitmentOffset = commitments;
    if (isFill(entry.kind)) commitments += txPerWorker * fills;
    return { ...entry, label: roundLabel(entry), fills, txPerWorker, commitmentOffset };
  });
}

/** Unique patient commitments every worker needs for the whole plan. */
export const commitmentsPerWorker = (plan: readonly Round[]) =>
  plan.reduce(
    (total, round) => total + (isFill(round.kind) ? round.txPerWorker * round.fills : 0),
    0,
  );

export const SLOT_COUNTS = { single: 1, pool: POOL_LOTS_PER_WORKER } as const;
