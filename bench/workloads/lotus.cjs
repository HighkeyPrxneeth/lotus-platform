"use strict";
// The Caliper workload for every LOTUS round. Fixtures come from bench/prepare.ts, so the only
// client work inside the measured window is signing and the Gateway round trips.
//
// Caliper starts one copy of this module per worker process. It calls initializeWorkloadModule
// once per round, submitTransaction once per transaction at the round's send rate, and
// cleanupWorkloadModule at the end of the round. `this.sutAdapter` (system under test) sends a
// request to Fabric; `this.roundArguments` holds the `arguments` from benchmark.json.
const { mkdirSync, readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { WorkloadModuleBase } = require("@hyperledger/caliper-core");

/** One Prometheus sample of the peer's per-channel transaction counter: labels, then the count. */
const TRANSACTION_COUNT_SAMPLE = /^ledger_transaction_count\{(.*)\} (\d+)$/;

/**
 * Block height and transaction counts by validation code, as the peer itself reports them. A
 * validation code is the peer's verdict on a transaction, such as VALID or MVCC_READ_CONFLICT (it
 * read a value another transaction changed first).
 */
async function peerCounters(url, channel) {
  const text = await (await fetch(url)).text();
  const counters = { height: 0, codes: {} };
  for (const line of text.split("\n")) {
    if (line.startsWith(`ledger_blockchain_height{channel="${channel}"}`))
      counters.height = Number(line.split(" ")[1]);
    const sample = TRANSACTION_COUNT_SAMPLE.exec(line);
    if (!sample || !sample[1].includes(`channel="${channel}"`)) continue;
    const code = /validation_code="([^"]+)"/.exec(sample[1])?.[1] ?? "UNKNOWN";
    counters.codes[code] = (counters.codes[code] ?? 0) + Number(sample[2]);
  }
  return counters;
}

/** New blocks and new transactions per validation code between two readings; zeros are left out. */
function counterDelta(before, after) {
  const codes = {};
  for (const [code, count] of Object.entries(after.codes)) {
    const delta = count - (before.codes[code] ?? 0);
    if (delta) codes[code] = delta;
  }
  return { blocks: after.height - before.height, codes };
}

class LotusWorkload extends WorkloadModuleBase {
  async initializeWorkloadModule(worker, workers, round, args, adapter, context) {
    await super.initializeWorkloadModule(worker, workers, round, args, adapter, context);
    this.fixture = JSON.parse(readFileSync(args.fixture, "utf8"));
    /** This worker's pharmacy, slots and patient commitments. */
    this.workerFixture = this.fixture.workers[worker];
    this.outDir = join(args.outDir, "rounds", args.label);
    mkdirSync(this.outDir, { recursive: true });
    /** How many transactions this worker has sent this round; also the next one's index. */
    this.sentCount = 0;
    this.records = [];
    // Picks the request builder for the round's kind by name: "dispense-batch" calls
    // build_dispense_batch below. So every build_* method is used, though none is named directly.
    this.buildRequest = this[`build_${args.kind.replaceAll("-", "_")}`];
    this.metricsUrl = this.fixture.metrics[this.invokerMsp()];
    // Rounds never overlap, so one worker's before and after readings bracket the whole round.
    if (worker === 0) this.before = await peerCounters(this.metricsUrl, this.fixture.channel);
  }

  /** The organization whose identity signs this round's transactions. */
  invokerMsp() {
    const { kind } = this.roundArguments;
    if (kind === "register-lot") return this.fixture.manufacturer.mspId;
    if (kind === "public-feed" || kind === "recall-check") return this.fixture.reader.mspId;
    return this.workerFixture.mspId;
  }

  /** The fields every request shares: where to send it and who signs it. */
  requestBase(invokerIdentity) {
    return {
      channel: this.fixture.channel,
      contractId: this.fixture.chaincode,
      invokerIdentity,
      invokerMspId: this.invokerMsp(),
    };
  }

  build_public_feed() {
    return {
      ...this.requestBase(this.fixture.reader.id),
      contractFunction: "Lotus:PublicFeed",
      readOnly: true,
    };
  }

  build_snapshot() {
    return {
      ...this.requestBase(this.workerFixture.pharmacy),
      contractFunction: "Lotus:Snapshot",
      readOnly: true,
    };
  }

  /** Reads one lot; `check` compares its recall status with what the fixture says it should be. */
  build_recall_check(index) {
    const lots = this.fixture.recallCheck;
    const { lotId, recalled } = lots[(index + this.workerIndex) % lots.length];
    return {
      ...this.requestBase(this.fixture.reader.id),
      contractFunction: "Lotus:PublicObject",
      contractArguments: [`lot:${lotId}`],
      readOnly: true,
      check: (result) => Boolean(JSON.parse(Buffer.from(result)).recallId) === recalled,
    };
  }

  /**
   * An Execute request with a request ID unique to this run, round, worker and transaction.
   * Credentials (permit secrets) travel as transient data, which never reaches the ledger.
   */
  executeRequest(invoker, index, command, payload, credentials) {
    const { runId } = this.fixture;
    const requestId = `${runId}-${this.roundIndex}-${this.workerIndex}-${index}`;
    return {
      ...this.requestBase(invoker),
      contractFunction: "Lotus:Execute",
      contractArguments: [requestId, command, JSON.stringify(payload)],
      transientMap: { credentials: JSON.stringify(credentials) },
    };
  }

  build_register_lot(index) {
    const { runId, lotExpiry, manufacturer } = this.fixture;
    // reconcile.ts counts the lots whose number starts with `<runId>-load-`.
    const lotNumber = `${runId}-load-${this.roundIndex}-${this.workerIndex}-${index}`;
    const payload = {
      name: "Benchmark medicine",
      code: "BENCH-1",
      lotNumber,
      quantity: "1000",
      expiry: lotExpiry,
    };
    return this.executeRequest(manufacturer.id, index, "registerLot", payload, {});
  }

  /** The unused patient commitment for fill `fill` of transaction `index` in this round. */
  commitment(index, fill) {
    const { commitmentOffset, fills } = this.roundArguments;
    return this.workerFixture.commitments[commitmentOffset + index * fills + fill];
  }

  /** One unit from the round's slots, taken round robin. */
  build_dispense(index) {
    const slots = this.workerFixture.slots[this.roundArguments.slots];
    const { lotId, permitId, permitSecret } = slots[index % slots.length];
    const payload = { lotId, permitId, quantity: "1", commitment: this.commitment(index, 0) };
    return this.executeRequest(this.workerFixture.pharmacy, index, "dispense", payload, {
      credential: permitSecret,
    });
  }

  /** Each item carries its permit secret under its index, the way the contract expects it. */
  build_dispense_batch(index) {
    const { lotId, permitId, permitSecret } = this.workerFixture.slots.single[0];
    const items = [];
    const credentials = {};
    for (let fill = 0; fill < this.roundArguments.fills; fill++) {
      items.push({ lotId, permitId, quantity: "1", commitment: this.commitment(index, fill) });
      credentials[fill] = permitSecret;
    }
    return this.executeRequest(
      this.workerFixture.pharmacy,
      index,
      "dispenseBatch",
      { items },
      credentials,
    );
  }

  /** Sends one transaction and records its timing, size and, for reads with a check, its answer. */
  async submitTransaction() {
    const { check, ...request } = this.buildRequest(this.sentCount++);
    const status = await this.sutAdapter.sendRequests(request);
    const result = status.GetResult();
    const committed = status.IsCommitted();
    this.records.push({
      start: status.GetTimeCreate(),
      end: status.GetTimeFinal(),
      ok: committed,
      bytes: committed && result ? result.length : 0,
      wrong: Boolean(committed && check && !check(result)),
    });
  }

  /** Writes this worker's records; worker 0 also writes the peer's counts for the round. */
  async cleanupWorkloadModule() {
    const file = join(this.outDir, `worker-${this.workerIndex}.json`);
    writeFileSync(file, JSON.stringify(this.records));
    if (this.workerIndex !== 0) return;
    const after = await peerCounters(this.metricsUrl, this.fixture.channel);
    const ledger = counterDelta(this.before, after);
    writeFileSync(join(this.outDir, "ledger.json"), JSON.stringify(ledger));
  }
}

module.exports.createWorkloadModule = () => new LotusWorkload();
