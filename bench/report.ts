// Turns one run's per-transaction records into the results table. Latency is from creation to
// final status; percentiles (p50, p95: the value half, or 95%, of transactions beat) are computed
// here because Caliper's own report has none.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { rateLabel, twoPlaces, type Round } from "./plan.ts";
import type { CpuSample } from "./sampler.ts";

/** One transaction as the workload recorded it; times are milliseconds since 1970. */
interface TxRow {
  start: number;
  end: number;
  ok: boolean;
  bytes: number;
  wrong: boolean;
}

/** What the peer counted during the round: new blocks, and transactions per validation code. */
interface LedgerDelta {
  blocks: number;
  codes: Record<string, number>;
}

export interface RoundResult {
  label: string;
  kind: string;
  rate: string;
  succeeded: number;
  failed: number;
  wrongAnswers: number;
  sendTps: number;
  throughputTps: number;
  fillsPerSecond: number;
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
  maxMs: number;
  avgResponseBytes: number;
  blocks: number;
  validationCodes: Record<string, number>;
  failureCauses: Record<string, number>;
  cpu: Record<string, number>;
}

/** The value at `share` of the way through a sorted list (nearest rank), or 0 for an empty one. */
const percentile = (sorted: readonly number[], share: number) =>
  sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)] ?? 0;

const mean = (values: readonly number[]) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;

/** Average CPU per container over the samples taken between `from` and `to`. */
function cpuDuring(samples: readonly CpuSample[], from: number, to: number) {
  const inside = samples.filter((sample) => sample.at >= from && sample.at <= to);
  const names = [...new Set(inside.flatMap((sample) => Object.keys(sample.cpu)))];
  return Object.fromEntries(
    names.map((name) => [name, Math.round(mean(inside.map((s) => s.cpu[name] ?? 0)))]),
  );
}

/**
 * Failure causes per round. Caliper's status object drops the cause and only its log keeps it, so
 * failures are attributed to the round the log is in at that point; rounds never overlap.
 */
export function failureCauses(dir: string) {
  const causes = new Map<string, Record<string, number>>();
  let round = "";
  for (const line of readFileSync(join(dir, "caliper.log"), "utf8").split("\n")) {
    round = /Started round \d+ \((.+)\)/.exec(line)?.[1] ?? round;
    const error = /Failed to perform \w+ transaction .* with error: (.*)$/.exec(line)?.[1];
    if (!error) continue;
    const cause = classifyFailure(error);
    const counts = causes.get(round) ?? {};
    counts[cause] = (counts[cause] ?? 0) + 1;
    causes.set(round, counts);
  }
  return causes;
}

/**
 * A short name for a failure. Validation code 11 is an MVCC read conflict: the transaction read a
 * value that another transaction changed before it was committed, so the peer rejected it.
 */
function classifyFailure(error: string) {
  const code = /status code: (\d+)/.exec(error)?.[1];
  if (code) return code === "11" ? "MVCC read conflict" : `validation code ${code}`;
  if (error.includes("exceeding concurrency limit")) return "peer concurrency limit";
  if (error.includes("DEADLINE_EXCEEDED")) return "client deadline";
  return error.slice(0, 80);
}

/** The figures for one round, from its workers' records and the peer's counters. */
export function roundResult(
  dir: string,
  round: Round,
  samples: readonly CpuSample[],
  causes: Record<string, number> = {},
): RoundResult {
  const folder = join(dir, "rounds", round.label);
  const rows = (existsSync(folder) ? readdirSync(folder) : [])
    .filter((file) => file.startsWith("worker-"))
    .flatMap((file) => JSON.parse(readFileSync(join(folder, file), "utf8")) as TxRow[]);
  if (!rows.length) throw new Error(`Round ${round.label} left no records; see caliper.log.`);
  const ledger = JSON.parse(readFileSync(join(folder, "ledger.json"), "utf8")) as LedgerDelta;
  const succeeded = rows.filter((row) => row.ok);
  const latencies = succeeded.map((row) => row.end - row.start).sort((a, b) => a - b);
  const firstStart = Math.min(...rows.map((row) => row.start));
  const lastStart = Math.max(...rows.map((row) => row.start));
  const lastEnd = Math.max(...rows.map((row) => row.end));
  // Send rate spans the sends; throughput spans from the first send to the last answer.
  const throughputTps = succeeded.length / ((lastEnd - firstStart) / 1000);
  return {
    label: round.label,
    kind: round.kind,
    rate: rateLabel(round.rate),
    succeeded: succeeded.length,
    failed: rows.length - succeeded.length,
    wrongAnswers: rows.filter((row) => row.wrong).length,
    sendTps: twoPlaces(rows.length / ((lastStart - firstStart) / 1000)),
    throughputTps: twoPlaces(throughputTps),
    fillsPerSecond: twoPlaces(throughputTps * round.fills),
    avgMs: Math.round(mean(latencies)),
    p50Ms: percentile(latencies, 0.5),
    p95Ms: percentile(latencies, 0.95),
    maxMs: latencies.at(-1) ?? 0,
    avgResponseBytes: Math.round(mean(succeeded.map((row) => row.bytes))),
    blocks: ledger.blocks,
    validationCodes: ledger.codes,
    failureCauses: causes,
    cpu: cpuDuring(samples, firstStart, lastEnd),
  };
}

/** Table column title and container name for each CPU column. */
const CPU_COLUMNS = [
  ["chaincode", "lotus-chaincode-1"],
  ["org1 peer", "lotus-peer0-org1-1"],
  ["org2 peer", "lotus-peer0-org2-1"],
  ["orderer", "lotus-orderer-1"],
] as const;

const otherFailures = ({ failureCauses }: RoundResult) =>
  Object.entries(failureCauses)
    .filter(([cause]) => cause !== "MVCC read conflict")
    .map(([cause, count]) => `${count} ${cause}`)
    .join(", ") || "0";

export function resultsTable(results: readonly RoundResult[]) {
  const head = [
    "Round",
    "Send rate (TPS)",
    "Throughput (TPS)",
    "Avg (ms)",
    "p50 (ms)",
    "p95 (ms)",
    "Success",
    "Failed",
    "MVCC conflicts",
    "Other failures",
    "Blocks",
    ...CPU_COLUMNS.map(([name]) => `${name} CPU %`),
  ];
  const rows = results.map((result) => [
    result.label,
    result.sendTps,
    result.throughputTps,
    result.avgMs,
    result.p50Ms,
    result.p95Ms,
    result.succeeded,
    result.failed,
    result.validationCodes.MVCC_READ_CONFLICT ?? 0,
    otherFailures(result),
    result.blocks,
    ...CPU_COLUMNS.map(([, container]) => result.cpu[container] ?? "n/a"),
  ]);
  // A Markdown table: header, separator, then one line per round.
  return [head, head.map(() => "---"), ...rows].map((row) => `| ${row.join(" | ")} |`).join("\n");
}
