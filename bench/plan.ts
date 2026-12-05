/**
 * What a benchmark run sends. Rounds run in this order, so the closing feed and snapshot rounds
 * read a ledger that the write rounds have grown.
 *
 * `PublicFeed` and `Snapshot` cost time in proportion to the ledger, and `lotus-smoke` keeps every
 * earlier run's state, so fixed rates would mean something different on every run. Their rates
 * are shares of the capacity probed just before the rounds start.
 */

/** Caliper worker processes; each acts as one pharmacy. */
export const WORKERS = Number(process.env.LOTUS_BENCH_WORKERS ?? 4);
export const DEFAULT_SECONDS = 20;

/** Lots each worker cycles through in the pooled dispense rounds. */
export const POOL_LOTS_PER_WORKER = 50;
const BATCH_FILLS = 25;
/** Transactions per worker in the closed-loop rounds, which must finish on any ledger size. */
const CLOSED_LOOP_TX = 5;

export type Kind =
  "public-feed" | "snapshot" | "recall-check" | "register-lot" | "dispense" | "dispense-batch";

/**
 * Which lots a dispense round touches:
 * - `shared`: one lot for all workers, each with its own pharmacy, stock record and permit
 * - `single`: one lot per worker
 * - `pool`: `POOL_LOTS_PER_WORKER` lots per worker, cycled round robin
 */
type SlotSet = "shared" | "single" | "pool";

/**
 * Open-loop fixed rate, open-loop linear ramp, or a constant number of unfinished requests.
 * Open loop means requests go out on schedule without waiting for earlier ones to finish, so an
 * overloaded network shows up as latency and failures rather than as a slower send rate.
 */
export type Rate = { tps: number } | { from: number; to: number } | { load: number };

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
}

/** Requests per second one caller gets from each scan, measured on the current ledger. */
export interface ReadCapacity {
  feedTps: number;
  snapshotTps: number;
}

/** A round before its label and sizes are worked out. */
interface Spec {
  kind: Kind;
  rate: Rate;
  description: string;
  name: string;
  slots?: SlotSet;
}

const fixed = (tps: number): Rate => ({ tps });
const ramp = (from: number, to: number): Rate => ({ from, to });
const tpsName = (rate: Rate) => ("tps" in rate ? `${rate.tps}tps` : "ramp");

/** Caliper's linear rate interpolates the gap between transactions, so its mean is harmonic. */
function meanTps(rate: Rate) {
  if ("tps" in rate) return rate.tps;
  if ("from" in rate) return 2 / (1 / rate.from + 1 / rate.to);
  throw new Error("A closed-loop round has no mean rate.");
}

const WRITES: Spec[] = [
  ...[fixed(50), fixed(100), fixed(200), ramp(50, 400)].map((rate) => ({
    kind: "register-lot" as const,
    rate,
    name: tpsName(rate),
    description: "registerLot submit",
  })),
  ...[fixed(4), fixed(8), fixed(16)].map((rate) => ({
    kind: "dispense" as const,
    slots: "shared" as const,
    rate,
    name: tpsName(rate),
    description: "dispense on one lot shared by every worker's pharmacy",
  })),
  ...[fixed(4), fixed(8)].map((rate) => ({
    kind: "dispense" as const,
    slots: "single" as const,
    rate,
    name: tpsName(rate),
    description: "dispense with one lot per worker",
  })),
  ...[fixed(50), fixed(100), fixed(200), ramp(50, 400)].map((rate) => ({
    kind: "dispense" as const,
    slots: "pool" as const,
    rate,
    name: tpsName(rate),
    description: `dispense across ${POOL_LOTS_PER_WORKER} lots per worker`,
  })),
  {
    kind: "dispense-batch",
    rate: fixed(2),
    name: "2tps",
    description: `dispenseBatch of ${BATCH_FILLS} fills with one lot per worker`,
  },
];

/** Rounds to two decimal places. */
export const twoPlaces = (value: number) => Math.round(value * 100) / 100;

/** Three fixed shares of capacity, then a ramp that ends at twice capacity. */
const scanRounds = (kind: Kind, capacity: number, description: string): Spec[] => [
  ...[25, 50, 100].map((percent) => ({
    kind,
    rate: fixed(twoPlaces((capacity * percent) / 100)),
    name: `${percent}pct`,
    description,
  })),
  {
    kind,
    rate: ramp(twoPlaces(capacity / 4), twoPlaces(capacity * 2)),
    name: "ramp",
    description,
  },
];

const readsBeforeWrites = ({ feedTps, snapshotTps }: ReadCapacity): Spec[] => [
  ...scanRounds("public-feed", feedTps, "PublicFeed evaluate as the public reader"),
  ...scanRounds("snapshot", snapshotTps, "Snapshot evaluate as a pharmacy"),
  ...[fixed(200), fixed(400), fixed(800), ramp(200, 1600)].map((rate) => ({
    kind: "recall-check" as const,
    rate,
    name: tpsName(rate),
    description: "PublicObject evaluate of a lot, checking its recall status",
  })),
];

const READS_AFTER_WRITES: Spec[] = [
  {
    kind: "public-feed",
    rate: { load: WORKERS },
    name: "grown",
    description: "PublicFeed evaluate after the write rounds, one request per worker at a time",
  },
  {
    kind: "snapshot",
    rate: { load: WORKERS },
    name: "grown",
    description: "Snapshot evaluate after the write rounds, one request per worker at a time",
  },
];

const isFill = (kind: Kind) => kind === "dispense" || kind === "dispense-batch";

const fillsPerTx = ({ kind }: Spec) => (kind === "dispense-batch" ? BATCH_FILLS : 1);

/** Enough transactions to last about `seconds` at the round's mean rate, split among workers. */
const txPerWorker = ({ rate }: Spec, seconds: number) =>
  "load" in rate ? CLOSED_LOOP_TX : Math.max(1, Math.ceil((meanTps(rate) * seconds) / WORKERS));

/**
 * Every round in order. Each fill needs an unused patient commitment, so each dispense round
 * starts where the previous one stopped in the worker's list (`commitmentOffset`).
 */
export function buildPlan(seconds: number, capacity: ReadCapacity): Round[] {
  let commitmentsUsed = 0;
  return [...readsBeforeWrites(capacity), ...WRITES, ...READS_AFTER_WRITES].map((spec) => {
    const fills = fillsPerTx(spec);
    const txCount = txPerWorker(spec, seconds);
    const commitmentOffset = commitmentsUsed;
    if (isFill(spec.kind)) commitmentsUsed += txCount * fills;
    // For example "dispense-pool-100tps"; rounds without slots skip that part.
    const label = [spec.kind, spec.slots, spec.name].filter(Boolean).join("-");
    return { ...spec, label, fills, txPerWorker: txCount, commitmentOffset };
  });
}

/** Unique patient commitments every worker needs for a run of this length. */
export const commitmentsPerWorker = (seconds: number) =>
  WRITES.filter((spec) => isFill(spec.kind)).reduce(
    (total, spec) => total + txPerWorker(spec, seconds) * fillsPerTx(spec),
    0,
  );

/** A rate as the results table shows it. */
export const rateLabel = (rate: Rate) => {
  if ("tps" in rate) return `${rate.tps}`;
  return "from" in rate ? `${rate.from} to ${rate.to}` : `${rate.load} in flight`;
};
