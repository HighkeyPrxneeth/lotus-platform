import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { publicFeed, type DispenseReceipt, type Lot, type Permit } from "@lotus/domain";
import { commitmentAt, newPermit } from "@lotus/zk";
import { Ledger, NETWORK } from "./ledger.ts";
import { prng, seededSecret, type Random } from "./stats.ts";

/**
 * Recall replay: real FDA recalls run through the real LOTUS code.
 *
 * Which lots each recall covered comes from FDA reports. Dispensing and recalling go through
 * `execute`, the engine the Fabric chaincode runs, and alerts come from the patient app's own
 * matching over the real public feed. Patients are simulated, because no public dataset records
 * who received which lot, so the rates below are assumptions and every recall gets the same cohort.
 *
 * A misrecorded lot is written to the ledger as a wrong record, and a recovered phone restarts from
 * an empty wallet and rediscovers its fills, so each error here is one the code actually made.
 */

interface Wallet {
  secret: string;
  nextIndex: number;
  issuedIndices: number[];
}

/** The patient app's module, loaded at run time because its types belong to the browser build. */
const device = (await import(
  new URL("../../../apps/web/src/lib/patient/recalls.ts", import.meta.url).href
)) as {
  discover(wallet: Wallet, feed: unknown): Wallet;
  matching(wallet: Wallet, feed: unknown): unknown[];
  affectedRecalls(mine: unknown[], feed: unknown): unknown[];
};

const FINDINGS = fileURLToPath(new URL("../../real-world-reports/findings/", import.meta.url));
const PATIENTS = 150;
const MAX_FILLS = 6;
const GUARDIAN_RECOVERY = 0.8;
const LINKED_RECORD = 0.85;
const BOOTSTRAP_ROUNDS = 2000;
const DAY = 86_400;

interface RecallInput {
  recall: string;
  classification: string;
  everyLot: boolean;
  lots: number;
}

interface Scenario {
  name: string;
  lotsPerProduct: number;
  lostPhones: number;
  misrecordedLots: number;
}

const SCENARIOS: Scenario[] = [
  { name: "No failures", lotsPerProduct: 12, lostPhones: 0, misrecordedLots: 0 },
  { name: "Expected", lotsPerProduct: 12, lostPhones: 0.05, misrecordedLots: 0.005 },
  { name: "Worst case", lotsPerProduct: 12, lostPhones: 0.2, misrecordedLots: 0.02 },
  { name: "Expected, 6 lots", lotsPerProduct: 6, lostPhones: 0.05, misrecordedLots: 0.005 },
  { name: "Expected, 24 lots", lotsPerProduct: 24, lostPhones: 0.05, misrecordedLots: 0.005 },
];

const METHODS = ["productCode", "lotus", "lotusPlusChannels"] as const;
type Method = (typeof METHODS)[number];

/** Patients in one recall, by whether they were alerted and whether they really took the lot. */
interface Counts {
  tp: number;
  fp: number;
  fn: number;
  tn: number;
}

const emptyCounts = (): Counts => ({ tp: 0, fp: 0, fn: 0, tn: 0 });

function tally(counts: Counts, alerted: boolean, affected: boolean): void {
  if (alerted && affected) counts.tp++;
  else if (alerted) counts.fp++;
  else if (affected) counts.fn++;
  else counts.tn++;
}

async function replay(
  input: RecallInput,
  scenario: Scenario,
  random: Random,
): Promise<Record<Method, Counts>> {
  const { lotsPerProduct, lostPhones, misrecordedLots } = scenario;
  const pick = (size: number) => Math.floor(random() * size);
  const cohort = Array.from({ length: PATIENTS }, (_, i) => ({
    secret: seededSecret(`${input.recall}:${i}`),
    fills: Array.from({ length: 1 + pick(MAX_FILLS) }, () => pick(lotsPerProduct)),
  }));
  const totalFills = cohort.reduce((sum, patient) => sum + patient.fills.length, 0);

  const ledger = await Ledger.create();
  const maker = await ledger.member("manufacturer", "Maker", 1);
  const pharmacy = await ledger.member("pharmacy", "Pharmacy", 1);
  const prescriber = await ledger.member("prescriber", "Prescriber", 1);
  const regulator = await ledger.member("regulator", "Regulator", 1);
  const lots: Lot[] = [];
  for (let i = 0; i < lotsPerProduct; i++) {
    const { lot } = await ledger.run<{ lot: Lot }>(maker.actor, "registerLot", {
      name: input.recall,
      code: input.recall,
      lotNumber: `${input.recall}-${i}`,
      quantity: String(totalFills),
      expiry: ledger.clock + 365 * DAY,
    });
    await ledger.deliver(maker, pharmacy, lot.id, String(totalFills));
    lots.push(lot);
  }

  for (const { secret, fills } of cohort) {
    for (const [index, received] of fills.entries()) {
      // A wrong scan records a different shelf lot of the same product.
      const wrongScan = random() < misrecordedLots;
      const recorded = wrongScan
        ? (received + 1 + pick(lotsPerProduct - 1)) % lotsPerProduct
        : received;
      const { permitSecret, holderCommit } = newPermit();
      const { permit } = await ledger.run<{ permit: Permit }>(prescriber.actor, "issuePermit", {
        code: input.recall,
        quantity: "1",
        expiry: ledger.clock + 30 * DAY,
        holderCommit,
      });
      await ledger.run<{ receipt: DispenseReceipt }>(pharmacy.actor, "dispense", {
        lotId: lots[recorded]!.id,
        permitId: permit.id,
        permitSecret,
        quantity: "1",
        commitment: commitmentAt(secret, index).toString(),
      });
    }
  }

  for (const lot of lots) await ledger.seal(lot.id);
  const recalled = input.everyLot ? lotsPerProduct : Math.min(input.lots, lotsPerProduct);
  for (let i = 0; i < recalled; i++)
    await ledger.run(regulator.actor, "recall", {
      lotId: lots[i]!.id,
      classification: 2,
      reason: "Replayed recall",
      instructions: "Contact your pharmacy.",
    });

  const feed = await publicFeed(ledger.repo, {
    network: NETWORK,
    checkedAt: ledger.clock,
    anonymityFloor: 1,
  });
  const counts = {
    productCode: emptyCounts(),
    lotus: emptyCounts(),
    lotusPlusChannels: emptyCounts(),
  };
  for (const { secret, fills } of cohort) {
    const affected = fills.some((lot) => lot < recalled);
    const linked = fills.some(() => random() < LINKED_RECORD);
    const lostPhone = random() < lostPhones;
    const restored = random() < GUARDIAN_RECOVERY;

    let alerted = false;
    if (!lostPhone || restored) {
      const issuedIndices = lostPhone ? [] : fills.map((_, index) => index);
      const start = { secret: secret.toString(), nextIndex: issuedIndices.length, issuedIndices };
      const wallet = lostPhone ? device.discover(start, feed) : start;
      alerted = device.affectedRecalls(device.matching(wallet, feed), feed).length > 0;
    }
    tally(counts.productCode, linked, affected);
    tally(counts.lotus, alerted, affected);
    // Existing channels still reach linked patients, and their alarms are not LOTUS output.
    if (linked && affected && !alerted) counts.lotusPlusChannels.tp++;
    else tally(counts.lotusPlusChannels, alerted, affected);
  }
  return counts;
}

const rate = (part: number, whole: number) => (whole ? part / whole : 1);

function measures({ tp, fp, fn, tn }: Counts) {
  return {
    precision: rate(tp, tp + fp),
    sensitivity: rate(tp, tp + fn),
    accuracy: rate(tp + tn, tp + fp + fn + tn),
  };
}

const pool = (recalls: Counts[]) =>
  recalls.reduce(
    (sum, c) => ({ tp: sum.tp + c.tp, fp: sum.fp + c.fp, fn: sum.fn + c.fn, tn: sum.tn + c.tn }),
    emptyCounts(),
  );

/** Pooled measures with 95% intervals from resampling whole recalls. */
function summarize(recalls: Counts[], random: Random) {
  const rounds = Array.from({ length: BOOTSTRAP_ROUNDS }, () =>
    measures(pool(recalls.map(() => recalls[Math.floor(random() * recalls.length)]!))),
  );
  const interval = (key: keyof ReturnType<typeof measures>) => {
    const sorted = rounds.map((round) => round[key]).sort((a, b) => a - b);
    return [sorted[Math.floor(0.025 * rounds.length)]!, sorted[Math.floor(0.975 * rounds.length)]!];
  };
  return {
    counts: pool(recalls),
    ...measures(pool(recalls)),
    intervals: {
      precision: interval("precision"),
      sensitivity: interval("sensitivity"),
      accuracy: interval("accuracy"),
    },
  };
}

const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
const NAMES: Record<Method, string> = {
  productCode: "Product-code matching",
  lotus: "LOTUS",
  lotusPlusChannels: "LOTUS + existing channels",
};

const inputs = JSON.parse(
  readFileSync(`${FINDINGS}recall-replay-input.json`, "utf8"),
) as RecallInput[];
const results = [];
for (const [position, scenario] of SCENARIOS.entries()) {
  const started = performance.now();
  const random = prng(position + 11);
  const recalls: Record<Method, Counts[]> = { productCode: [], lotus: [], lotusPlusChannels: [] };
  for (const input of inputs) {
    const counts = await replay(input, scenario, random);
    for (const method of METHODS) recalls[method].push(counts[method]);
  }
  const methods = Object.fromEntries(
    METHODS.map((method) => [method, summarize(recalls[method], random)]),
  ) as Record<Method, ReturnType<typeof summarize>>;
  const { lotus } = methods;
  if (scenario.lostPhones === 0 && (lotus.counts.fp || lotus.counts.fn))
    throw new Error(`LOTUS erred with no failures injected: ${JSON.stringify(lotus.counts)}`);
  results.push({ ...scenario, methods });
  console.log(
    `${scenario.name}: LOTUS precision ${percent(lotus.precision)}, sensitivity ${percent(lotus.sensitivity)}, accuracy ${percent(lotus.accuracy)} (${((performance.now() - started) / 1000).toFixed(0)} s)`,
  );
}

const everyLot = inputs.filter((input) => input.everyLot).length;
writeFileSync(
  `${FINDINGS}recall-replay.json`,
  `${JSON.stringify({ recalls: inputs.length, everyLot, patientsPerRecall: PATIENTS, results }, null, 2)}\n`,
);
writeFileSync(
  `${FINDINGS}RECALL-REPLAY.md`,
  [
    "# Recall replay",
    "",
    `${inputs.length} real FDA prescription recalls (${everyLot} covering every lot) run through the real rule engine and the patient app's matching. Generated by \`research/redteam/src/recall-replay.ts\`.`,
    "",
    "Real: which lots each recall covered, the rule engine, the public feed and device matching.",
    `Assumed: ${PATIENTS} simulated patients per recall with 1–${MAX_FILLS} fills, lots of equal size, ${GUARDIAN_RECOVERY * 100}% of lost phones restored, ${LINKED_RECORD * 100}% of fills linked to a record, and every patient enrolled.`,
    "",
    "| Scenario | Lost phones | Wrong lot scanned | Lots per product | Method | Precision | Sensitivity | Accuracy |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ...results.flatMap(({ name, lostPhones, misrecordedLots, lotsPerProduct, methods }) =>
      METHODS.map((method) => {
        const m = methods[method];
        const cell = (key: "precision" | "sensitivity" | "accuracy") =>
          `${percent(m[key])} (${percent(m.intervals[key][0]!)}–${percent(m.intervals[key][1]!)})`;
        return `| ${name} | ${percent(lostPhones)} | ${percent(misrecordedLots)} | ${lotsPerProduct} | ${NAMES[method]} | ${cell("precision")} | ${cell("sensitivity")} | ${cell("accuracy")} |`;
      }),
    ),
    "",
    "Brackets are 95% intervals from resampling recalls. They cover which recalls were sampled, not the assumptions.",
    "",
  ].join("\n"),
);
