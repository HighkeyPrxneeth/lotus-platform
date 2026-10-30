"use strict";
// The Caliper workload for every LOTUS round. Fixtures come from bench/prepare.ts, so the only
// client work inside the measured window is signing and the Gateway round trips.
const { mkdirSync, readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { WorkloadModuleBase } = require("@hyperledger/caliper-core");

const CHANNEL_SAMPLE = /^ledger_transaction_count\{(.*)\} (\d+)$/;

/** Block height and transaction counts by validation code, as the peer itself reports them. */
async function peerCounters(url, channel) {
  const text = await (await fetch(url)).text();
  const counters = { height: 0, codes: {} };
  for (const line of text.split("\n")) {
    if (line.startsWith(`ledger_blockchain_height{channel="${channel}"}`))
      counters.height = Number(line.split(" ")[1]);
    const sample = CHANNEL_SAMPLE.exec(line);
    if (!sample || !sample[1].includes(`channel="${channel}"`)) continue;
    const code = /validation_code="([^"]+)"/.exec(sample[1])?.[1] ?? "UNKNOWN";
    counters.codes[code] = (counters.codes[code] ?? 0) + Number(sample[2]);
  }
  return counters;
}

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
    this.own = this.fixture.workers[worker];
    this.outDir = join(args.outDir, "rounds", args.label);
    mkdirSync(this.outDir, { recursive: true });
    this.sent = 0;
    this.rows = [];
    this.build = this[`build_${args.kind.replaceAll("-", "_")}`];
    this.metricsUrl = this.fixture.metrics[this.invokerMsp()];
    // Rounds never overlap, so one worker's before and after readings bracket the whole round.
    if (worker === 0) this.before = await peerCounters(this.metricsUrl, this.fixture.channel);
  }

  invokerMsp() {
    const { kind } = this.roundArguments;
    if (kind === "register-lot") return this.fixture.manufacturer.mspId;
    if (kind === "public-feed" || kind === "recall-check") return this.fixture.reader.mspId;
    return this.own.mspId;
  }

  base(invokerIdentity) {
    return {
      channel: this.fixture.channel,
      contractId: this.fixture.chaincode,
      invokerIdentity,
      invokerMspId: this.invokerMsp(),
    };
  }

  build_public_feed() {
    return {
      ...this.base(this.fixture.reader.id),
      contractFunction: "Lotus:PublicFeed",
      readOnly: true,
    };
  }

  build_snapshot() {
    return {
      ...this.base(this.own.pharmacy),
      contractFunction: "Lotus:Snapshot",
      readOnly: true,
    };
  }

  build_recall_check(index) {
    const lots = this.fixture.recallCheck;
    const { lotId, recalled } = lots[(index + this.workerIndex) % lots.length];
    return {
      ...this.base(this.fixture.reader.id),
      contractFunction: "Lotus:PublicObject",
      contractArguments: [`lot:${lotId}`],
      readOnly: true,
      check: (result) => Boolean(JSON.parse(Buffer.from(result)).recallId) === recalled,
    };
  }

  execute(invoker, index, command, payload, credentials) {
    const { runId } = this.fixture;
    const requestId = `${runId}-${this.roundIndex}-${this.workerIndex}-${index}`;
    return {
      ...this.base(invoker),
      contractFunction: "Lotus:Execute",
      contractArguments: [requestId, command, JSON.stringify(payload)],
      transientMap: { credentials: JSON.stringify(credentials) },
    };
  }

  build_register_lot(index) {
    const { runId, lotExpiry, manufacturer } = this.fixture;
    const lotNumber = `${runId}-load-${this.roundIndex}-${this.workerIndex}-${index}`;
    const payload = {
      name: "Benchmark medicine",
      code: "BENCH-1",
      lotNumber,
      quantity: "1000",
      expiry: lotExpiry,
    };
    return this.execute(manufacturer.id, index, "registerLot", payload, {});
  }

  commitment(index, fill) {
    const { commitmentOffset, fills } = this.roundArguments;
    return this.own.commitments[commitmentOffset + index * fills + fill];
  }

  build_dispense(index) {
    const slots = this.own.slots[this.roundArguments.slots];
    const { lotId, permitId, permitSecret } = slots[index % slots.length];
    const payload = { lotId, permitId, quantity: "1", commitment: this.commitment(index, 0) };
    return this.execute(this.own.pharmacy, index, "dispense", payload, {
      credential: permitSecret,
    });
  }

  /** Each item carries its permit secret under its index, the way the contract expects it. */
  build_dispense_batch(index) {
    const { lotId, permitId, permitSecret } = this.own.slots.single[0];
    const items = [];
    const credentials = {};
    for (let fill = 0; fill < this.roundArguments.fills; fill++) {
      items.push({ lotId, permitId, quantity: "1", commitment: this.commitment(index, fill) });
      credentials[fill] = permitSecret;
    }
    return this.execute(this.own.pharmacy, index, "dispenseBatch", { items }, credentials);
  }

  async submitTransaction() {
    const { check, ...request } = this.build(this.sent++);
    const status = await this.sutAdapter.sendRequests(request);
    const result = status.GetResult();
    const committed = status.IsCommitted();
    this.rows.push({
      start: status.GetTimeCreate(),
      end: status.GetTimeFinal(),
      ok: committed,
      bytes: committed && result ? result.length : 0,
      wrong: Boolean(committed && check && !check(result)),
    });
  }

  async cleanupWorkloadModule() {
    const file = join(this.outDir, `worker-${this.workerIndex}.json`);
    writeFileSync(file, JSON.stringify(this.rows));
    if (this.workerIndex !== 0) return;
    const after = await peerCounters(this.metricsUrl, this.fixture.channel);
    const ledger = counterDelta(this.before, after);
    writeFileSync(join(this.outDir, "ledger.json"), JSON.stringify(ledger));
  }
}

module.exports.createWorkloadModule = () => new LotusWorkload();
