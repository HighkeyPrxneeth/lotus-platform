// Builds the fixtures a run needs on lotus-smoke through the Fabric Gateway. Staff are fixed and
// reused between runs, because a pool certificate can be enrolled only once on a channel. Every
// lot and permit belongs to one run: its run ID is in the lot number and in each request ID.
import { randomUUID } from "node:crypto";
import { commitmentAt, newPatientSecret, newPermit } from "@lotus/zk";
import type { GatewayConfig, GatewayIdentity } from "../network/lib/identities.ts";
import { identityId } from "../network/lib/identities.ts";
import { SMOKE_CHANNEL } from "../network/lib/settings.ts";
import { decode, Gateways } from "../network/test/support.ts";
import { POOL_LOTS_PER_WORKER, WORKERS } from "./plan.ts";

type Contract = ReturnType<Gateways["contract"]>;

const DAY = 86_400;
/** Stock and permit balance per slot; more than any run can dispense. */
const STOCK = 1_000_000;
const PRODUCT = "BENCH-1";
const RECALL_CHECK_LOTS = 16;
/** Prepare traffic stays near one block's worth of in-flight transactions. */
const PARALLEL = 16;

export interface Staff {
  id: string;
  role: string;
  orgId: string;
  mspId: string;
  identity: GatewayIdentity;
}

/** A staff member with a contract handle that signs as them. */
interface Member extends Staff {
  contract: Contract;
}

/**
 * A slot is one pharmacy's right to dispense from one lot: the lot, and a permit with its secret.
 * Each worker dispenses only from its own slots, so workers never share a stock record.
 */
export interface Slot {
  lotId: string;
  permitId: string;
  permitSecret: string;
}

interface WorkerFixture {
  pharmacy: string;
  mspId: string;
  slots: { shared: Slot[]; single: Slot[]; pool: Slot[] };
  /** Patient commitments computed in advance, so none is computed inside a measured round. */
  commitments: string[];
}

/** Everything the Caliper workload reads, written to fixture.json in the run's folder. */
export interface Fixture {
  runId: string;
  channel: string;
  chaincode: string;
  reader: { id: string; mspId: string };
  manufacturer: { id: string; mspId: string };
  recallCheck: { lotId: string; recalled: boolean }[];
  metrics: Record<string, string>;
  lotExpiry: number;
  workers: WorkerFixture[];
}

/** Certificates are chosen clear of the ones the Fabric smoke test binds on this channel. */
const ROSTER = [
  { id: "bench-manufacturer", role: "manufacturer", certificate: "User3@org2.example.com" },
  { id: "bench-distributor", role: "distributor", certificate: "User4@org2.example.com" },
  { id: "bench-prescriber", role: "prescriber", certificate: "User5@org1.example.com" },
  { id: "bench-regulator", role: "regulator", certificate: "User6@org1.example.com" },
  ...Array.from({ length: WORKERS }, (_, n) => ({
    id: `bench-pharmacy-${n}`,
    role: "pharmacy",
    certificate: `User${7 + n}@org1.example.com`,
  })),
];

/** Runs `task` over `items` with at most `PARALLEL` running at once, preserving result order. */
async function inParallel<T, R>(items: readonly T[], task: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  // Each lane takes the next unclaimed item until none is left.
  const lane = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await task(items[index]!);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, lane));
  return results;
}

/**
 * Both organizations endorse every transaction, and under setup load one peer can be a block behind
 * the other, so a step can briefly fail on state its predecessor just committed.
 */
const STALE_PEER = /NOT_FOUND|INSUFFICIENT_STOCK/;

/** Submits one LOTUS command, retrying up to 20 times, 250 ms apart, while a peer lags behind. */
const execute = async (
  contract: Contract,
  command: string,
  payload: Record<string, unknown>,
  requestId: string = randomUUID(),
) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return decode(
        await contract.submit("Execute", {
          arguments: [requestId, command, JSON.stringify(payload)],
        }),
      );
    } catch (error) {
      const { details = [] } = error as { details?: { message: string }[] };
      if (attempt >= 20 || !details.some((detail) => STALE_PEER.test(detail.message))) throw error;
      await new Promise((done) => setTimeout(done, 250));
    }
  }
};

/** Registers the staff once. Fixed request IDs make every step safe to repeat. */
async function ensureStaff(config: GatewayConfig, gateways: Gateways): Promise<Staff[]> {
  const operator = gateways.contract(
    config.identities[config.publicReader.id]!,
    SMOKE_CHANNEL,
    config.chaincode,
  );
  return inParallel(ROSTER, async ({ id, role, certificate }) => {
    const identity = config.identityPool.find((i) => i.certificate.includes(`/${certificate}/`));
    if (!identity) throw new Error(`gateway.json has no pool identity ${certificate}.`);
    const { organization } = await execute(
      operator,
      "createOrganization",
      { name: `Benchmark ${id}`, type: role, region: 1, facility: "Benchmark facility" },
      `bench-org-${id}`,
    );
    await execute(
      operator,
      "registerActor",
      { id, role, orgId: organization.id, name: `Benchmark ${id}` },
      `bench-actor-${id}`,
    );
    await operator
      .submitTransaction("EnrollIdentity", identity.mspId, identityId(identity.certificate), id)
      .catch((error: { details?: { message: string }[]; message: string }) => {
        const text = [error.message, ...(error.details ?? []).map((detail) => detail.message)].join(
          " ",
        );
        if (!text.includes("already assigned")) throw error;
      });
    return { id, role, orgId: organization.id, mspId: identity.mspId, identity };
  });
}

/** What every fixture step needs: the run, the supply-side staff, and the expiry dates. */
interface Setup {
  runId: string;
  manufacturer: Member;
  distributor: Member;
  prescriber: Member;
  /** Seconds since 1970 when preparation started. */
  now: number;
  lotExpiry: number;
}

async function registerLot(setup: Setup, lotNumber: string, quantity: number) {
  const { lot } = await execute(setup.manufacturer.contract, "registerLot", {
    name: "Benchmark medicine",
    code: PRODUCT,
    lotNumber: `${setup.runId}-${lotNumber}`,
    quantity: String(quantity),
    expiry: setup.lotExpiry,
  });
  return lot.id as string;
}

/** Ships stock and has the receiver accept it: two-sided custody, as in the real app. */
async function transfer(
  lotId: string,
  from: { contract: Contract },
  to: { contract: Contract; orgId: string },
  quantity: number,
) {
  const { shipment } = await execute(from.contract, "ship", {
    lotId,
    toOrgId: to.orgId,
    quantity: String(quantity),
  });
  await execute(to.contract, "receive", { shipmentId: shipment.id, action: "accept" });
}

/** A lot taken through two-sided custody to `holders`, each with its own open permit. */
async function stockLot(setup: Setup, lotNumber: string, holders: Member[]): Promise<Slot[]> {
  const { manufacturer, distributor, prescriber, now } = setup;
  const lotId = await registerLot(setup, lotNumber, STOCK * holders.length);
  await transfer(lotId, manufacturer, distributor, STOCK * holders.length);
  const slots: Slot[] = [];
  for (const holder of holders) {
    await transfer(lotId, distributor, holder, STOCK);
    const credential = newPermit();
    const { permit } = await execute(prescriber.contract, "issuePermit", {
      code: PRODUCT,
      quantity: String(STOCK),
      expiry: now + 30 * DAY,
      holderCommit: credential.holderCommit,
    });
    slots.push({ lotId, permitId: permit.id, permitSecret: credential.permitSecret });
  }
  return slots;
}

/** One worker's own lots: a single lot, then its pool of `POOL_LOTS_PER_WORKER` lots. */
async function stockWorkerLots(setup: Setup, pharmacy: Member, worker: number) {
  const single = await stockLot(setup, `single-${worker}`, [pharmacy]);
  const lots = Array.from({ length: POOL_LOTS_PER_WORKER }, (_, n) => n);
  const pool = await inParallel(lots, (n) => stockLot(setup, `pool-${worker}-${n}`, [pharmacy]));
  return { single, pool: pool.flat() };
}

/** Lots for the recall-check rounds; every fourth is recalled, so the answers can be checked. */
function registerRecallCheckLots(setup: Setup, regulator: Member) {
  const recallLots = Array.from({ length: RECALL_CHECK_LOTS }, (_, n) => n);
  return inParallel(recallLots, async (n) => {
    const lotId = await registerLot(setup, `recall-check-${n}`, 1);
    const recalled = n % 4 === 0;
    if (recalled)
      await execute(regulator.contract, "recall", {
        lotId,
        classification: 2,
        reason: "Benchmark recall",
        instructions: "Return to the pharmacy.",
      });
    return { lotId, recalled };
  });
}

/** Each worker's slots and its list of fresh patient commitments, all from one patient secret. */
function workerFixtures(
  pharmacies: Member[],
  shared: Slot[],
  perWorker: { single: Slot[]; pool: Slot[] }[],
  commitmentsPerWorker: number,
): WorkerFixture[] {
  return pharmacies.map(({ id, mspId }, worker) => {
    const patient = newPatientSecret();
    return {
      pharmacy: id,
      mspId,
      slots: { shared: [shared[worker]!], ...perWorker[worker]! },
      commitments: Array.from({ length: commitmentsPerWorker }, (_, i) =>
        commitmentAt(patient, i).toString(),
      ),
    };
  });
}

export async function prepareFixture(
  config: GatewayConfig,
  runId: string,
  commitmentsPerWorker: number,
): Promise<{ fixture: Fixture; staff: Staff[] }> {
  const gateways = new Gateways();
  try {
    const staff = await ensureStaff(config, gateways);
    const member = (id: string): Member => {
      const person = staff.find((s) => s.id === id)!;
      const contract = gateways.contract(person.identity, SMOKE_CHANNEL, config.chaincode);
      return { ...person, contract };
    };
    const manufacturer = member("bench-manufacturer");
    const distributor = member("bench-distributor");
    const prescriber = member("bench-prescriber");
    const regulator = member("bench-regulator");
    const pharmacies = Array.from({ length: WORKERS }, (_, n) => member(`bench-pharmacy-${n}`));
    const now = Math.floor(Date.now() / 1000);
    const setup: Setup = {
      runId,
      manufacturer,
      distributor,
      prescriber,
      now,
      lotExpiry: now + 365 * DAY,
    };

    // The shared lot first, then every worker's own lots side by side, then the recall checks.
    const shared = await stockLot(setup, "shared", pharmacies);
    const perWorker = await Promise.all(
      pharmacies.map((pharmacy, worker) => stockWorkerLots(setup, pharmacy, worker)),
    );
    const recallCheck = await registerRecallCheckLots(setup, regulator);

    const fixture: Fixture = {
      runId,
      channel: SMOKE_CHANNEL,
      chaincode: config.chaincode,
      reader: {
        id: config.publicReader.id,
        mspId: config.identities[config.publicReader.id]!.mspId,
      },
      manufacturer: { id: manufacturer.id, mspId: manufacturer.mspId },
      recallCheck,
      // Each peer's Prometheus metrics, read by the workload before and after each round.
      metrics: Object.fromEntries(
        config.peers.map((peer) => [peer.mspId, peer.healthUrl.replace("/healthz", "/metrics")]),
      ),
      lotExpiry: setup.lotExpiry,
      workers: workerFixtures(pharmacies, shared, perWorker, commitmentsPerWorker),
    };
    return { fixture, staff };
  } finally {
    gateways.close();
  }
}
