// Turns one run's per-transaction records into the results table.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { rateLabel, type Round } from "./plan.ts";
import type { CpuSample } from "./sampler.ts";

interface TxRow {
  start: number;
  end: number;
  ok: boolean;
  bytes: number;
  wrong: boolean;
}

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
  cpu: Record<string, number>;
}

const percentile = (sorted: readonly number[], share: number) =>
  sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)] ?? 0;

const mean = (values: readonly number[]) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;

const round2 = (value: number) => Math.round(value * 100) / 100;

function cpuDuring(samples: readonly CpuSample[], from: number, to: number) {
  const inside = samples.filter((sample) => sample.at >= from && sample.at <= to);
  const names = [...new Set(inside.flatMap((sample) => Object.keys(sample.cpu)))];
  return Object.fromEntries(
    names.map((name) => [name, Math.round(mean(inside.map((s) => s.cpu[name] ?? 0)))]),
  );
}

export function roundResult(dir: string, round: Round, samples: readonly CpuSample[]): RoundResult {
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
  const throughputTps = succeeded.length / ((lastEnd - firstStart) / 1000);
  return {
    label: round.label,
    kind: round.kind,
    rate: rateLabel(round.rate),
    succeeded: succeeded.length,
    failed: rows.length - succeeded.length,
    wrongAnswers: rows.filter((row) => row.wrong).length,
    sendTps: round2(rows.length / ((lastStart - firstStart) / 1000)),
    throughputTps: round2(throughputTps),
    fillsPerSecond: round2(throughputTps * round.fills),
    avgMs: Math.round(mean(latencies)),
    p50Ms: percentile(latencies, 0.5),
    p95Ms: percentile(latencies, 0.95),
    maxMs: latencies.at(-1) ?? 0,
    avgResponseBytes: Math.round(mean(succeeded.map((row) => row.bytes))),
    blocks: ledger.blocks,
    validationCodes: ledger.codes,
    cpu: cpuDuring(samples, firstStart, lastEnd),
  };
}

const CPU_COLUMNS = [
  ["chaincode", "lotus-chaincode-1"],
  ["org1 peer", "lotus-peer0-org1-1"],
  ["org2 peer", "lotus-peer0-org2-1"],
  ["orderer", "lotus-orderer-1"],
] as const;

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
    "Blocks",
    ...CPU_COLUMNS.map(([name]) => `${name} CPU %`),
  ];
  const rows = results.map((r) => [
    r.label,
    r.sendTps,
    r.throughputTps,
    r.avgMs,
    r.p50Ms,
    r.p95Ms,
    r.succeeded,
    r.failed,
    r.validationCodes.MVCC_READ_CONFLICT ?? 0,
    r.blocks,
    ...CPU_COLUMNS.map(([, container]) => r.cpu[container] ?? "n/a"),
  ]);
  return [head, head.map(() => "---"), ...rows].map((row) => `| ${row.join(" | ")} |`).join("\n");
}
