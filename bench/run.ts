// `npm run bench`: checks the network, prepares fixtures on lotus-smoke, runs Caliper and writes
// the results to test-results/caliper/<run-id>/. Options: --seconds <n> per round (default 20),
// --rounds <prefix> to run only the rounds whose label starts with it.
//
// Hyperledger Caliper is a benchmark tool for blockchains: it sends transactions at a set rate
// from several worker processes and records how each one fared. A round is one rate and one kind
// of transaction; plan.ts lists them.
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import type { GatewayConfig } from "../network/lib/identities.ts";
import { SMOKE_CHANNEL } from "../network/lib/settings.ts";
import { decode, Gateways } from "../network/test/support.ts";
import { WATCHED_CONTAINERS, writeCaliperConfig } from "./caliper-config.ts";
import { buildPlan, commitmentsPerWorker, DEFAULT_SECONDS, type Round } from "./plan.ts";
import { prepareFixture } from "./prepare.ts";
import { probeReads } from "./probe.ts";
import { reconcile } from "./reconcile.ts";
import { failureCauses, resultsTable, roundResult } from "./report.ts";
import { startCpuSampler } from "./sampler.ts";
import { startSealer } from "./sealer.ts";

const BENCH_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(BENCH_DIR, "..");
const CALIPER = join(BENCH_DIR, "node_modules/@hyperledger/caliper-cli/caliper.js");
const NOT_RUNNING = "The Fabric network is not running. Start it with `npm run network:up`.";

const started = Date.now();
/** Prints a progress line with the seconds since the run started. */
const progress = (message: string) =>
  console.log(`[${((Date.now() - started) / 1000).toFixed(0).padStart(4)}s] ${message}`);

function readGateway(): GatewayConfig {
  const path = process.env.LOTUS_FABRIC_CONFIG ?? join(ROOT, "network/.state/gateway.json");
  if (!existsSync(path)) throw new Error(`${NOT_RUNNING} (no ${path})`);
  return JSON.parse(readFileSync(path, "utf8"));
}

/** Checks every node's health URL and that lotus-smoke answers; returns the ledger's size. */
async function checkNetwork(config: GatewayConfig) {
  for (const { name, healthUrl } of [...config.peers, config.orderer]) {
    const healthy = await fetch(healthUrl, { signal: AbortSignal.timeout(3000) }).then(
      (response) => response.ok,
      () => false,
    );
    if (!healthy) throw new Error(`${NOT_RUNNING} (${name} does not answer ${healthUrl})`);
  }
  const gateways = new Gateways();
  try {
    const operator = config.identities[config.publicReader.id]!;
    const contract = gateways.contract(operator, SMOKE_CHANNEL, config.chaincode);
    const feed = decode(await contract.evaluateTransaction("PublicFeed"));
    return { lots: feed.lots.length as number, leaves: feed.leaves.length as number };
  } catch (error) {
    throw new Error(`The ${SMOKE_CHANNEL} channel does not answer: ${(error as Error).message}`);
  } finally {
    gateways.close();
  }
}

/** Reads and checks the command-line options. */
function readOptions() {
  const { values } = parseArgs({
    options: { seconds: { type: "string" }, rounds: { type: "string" } },
  });
  const seconds = Number(values.seconds ?? DEFAULT_SECONDS);
  if (!Number.isInteger(seconds) || seconds < 1) throw new Error("--seconds is a whole number.");
  return { seconds, roundPrefix: values.rounds };
}

/** Caliper lives in bench/node_modules, its own npm project, and is installed on first use. */
function installCaliperOnce() {
  if (existsSync(CALIPER)) return;
  progress("Installing Caliper into bench/node_modules");
  execFileSync("npm", ["ci", "--no-audit", "--no-fund"], { cwd: BENCH_DIR, stdio: "inherit" });
}

/**
 * A short, sortable, unique run ID: `b`, the UTC time as YYMMDDHHmm, then four random hex digits.
 * For example 2026-12-04T10:20:30Z gives `b2612041020` plus the random part.
 */
function newRunId() {
  // "2026-12-04T10:20:30.123Z" without - : T is "20261204102030.123Z"; characters 2 to 11 are
  // the two-digit year through the minute.
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(2, 12);
  return `b${stamp}${randomBytes(2).toString("hex")}`;
}

function launchCaliper(dir: string, network: string, benchmark: string) {
  const log = createWriteStream(join(dir, "caliper.log"));
  const child = spawn(
    process.execPath,
    [
      CALIPER,
      "launch",
      "manager",
      "--caliper-workspace",
      BENCH_DIR,
      "--caliper-networkconfig",
      network,
      "--caliper-benchconfig",
      benchmark,
      "--caliper-flow-only-test",
      "--caliper-report-path",
      join(dir, "report.html"),
    ],
    { cwd: BENCH_DIR, stdio: ["ignore", "pipe", "pipe"] },
  );
  child.stdout.pipe(log);
  child.stderr.pipe(log);
  return new Promise<void>((done, reject) => {
    child.once("error", reject);
    child.once("exit", (code) =>
      code === 0 ? done() : reject(new Error(`Caliper exited with ${code}; see ${log.path}.`)),
    );
  });
}

/**
 * Runs Caliper while sampling container CPU and sealing pending fills in the background, then
 * stops both. The sealer stops first, so its last pass seals what the rounds left pending.
 */
async function runRounds(config: GatewayConfig, dir: string, network: string, benchmark: string) {
  const sampler = startCpuSampler(WATCHED_CONTAINERS);
  const sealer = startSealer(config);
  await launchCaliper(dir, network, benchmark);
  const sealing = await sealer.stop();
  const samples = await sampler.stop();
  return { sealing, samples };
}

async function main() {
  const { seconds, roundPrefix } = readOptions();

  const config = readGateway();
  const before = await checkNetwork(config);
  progress(`Network healthy; ${SMOKE_CHANNEL} holds ${before.lots} lots, ${before.leaves} leaves`);
  installCaliperOnce();

  const runId = newRunId();
  const dir = join(ROOT, "test-results/caliper", runId);
  mkdirSync(dir, { recursive: true });

  progress(`Run ${runId}: preparing fixtures`);
  const { fixture, staff } = await prepareFixture(config, runId, commitmentsPerWorker(seconds));
  const capacity = await probeReads(config, staff.find((s) => s.role === "pharmacy")!.identity);
  progress(
    `Probed ${capacity.feedTps.toFixed(1)} feeds/s and ${capacity.snapshotTps.toFixed(1)} ` +
      `snapshots/s on ${capacity.lots} lots, ${capacity.leaves} leaves`,
  );
  const plan: Round[] = buildPlan(seconds, capacity).filter((round) =>
    round.label.startsWith(roundPrefix ?? ""),
  );
  if (!plan.length) throw new Error(`No round starts with "${roundPrefix}".`);
  const { network, benchmark } = writeCaliperConfig(config, plan, fixture, staff, dir, BENCH_DIR);

  progress(`Fixtures ready; running ${plan.length} rounds of about ${seconds}s`);
  const { sealing, samples } = await runRounds(config, dir, network, benchmark);

  const causes = failureCauses(dir);
  const results = plan.map((round) => roundResult(dir, round, samples, causes.get(round.label)));
  const reconciliation = await reconcile(config, plan, results, fixture, staff);
  const after = await checkNetwork(config);
  const summary = {
    runId,
    seconds,
    durationSeconds: Math.round((Date.now() - started) / 1000),
    ledgerBefore: before,
    capacity,
    ledgerAfter: after,
    reconciliation,
    sealing,
    results,
  };
  const table = resultsTable(results);
  writeFileSync(join(dir, "summary.json"), JSON.stringify(summary, null, 2));
  writeFileSync(join(dir, "summary.md"), `${table}\n`);
  console.log(`\n${table}\n`);
  console.log(`Ledger after the run: ${after.lots} lots, ${after.leaves} leaves`);
  console.log(`Reconciliation: ${JSON.stringify(reconciliation)}`);
  console.log(`Sealing: ${JSON.stringify(sealing)}`);
  progress(`Done. Report: ${join(dir, "report.html")}`);
  const wrongAnswers = results.reduce((sum, result) => sum + result.wrongAnswers, 0);
  if (!reconciliation.matches || wrongAnswers)
    throw new Error("Caliper's counts disagree with the ledger; see summary.json.");
}

main().then(
  // snarkjs, pulled in through @lotus/zk, keeps a worker-backed curve alive.
  () => process.exit(0),
  (error: Error & { details?: { message: string }[] }) => {
    console.error(
      [error.message, ...(error.details ?? []).map((detail) => detail.message)].join("\n"),
    );
    process.exit(1);
  },
);
