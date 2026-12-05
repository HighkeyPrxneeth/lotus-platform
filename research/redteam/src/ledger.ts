/**
 * An in-memory ledger driven only through the domain engine's `execute`, which is the same code
 * the Fabric chaincode runs. Attacks that touch ledger rules use it, so their results describe
 * the real command path rather than a model of it.
 */
import { commitmentAt, newPermit } from "@lotus/zk";
import { loadVerificationKey } from "@lotus/zk/artifacts";
import {
  execute,
  type ActorIdentity,
  type CommandReceipt,
  type Leaf,
  type Lot,
  type Organization,
  type PendingLeaf,
  type Permit,
  type Recall,
  type Repository,
} from "@lotus/domain";

export const NETWORK = "lotus-redteam";
const START = 1_800_000_000;
const DAY = 86_400;

export const OPERATOR: ActorIdentity = { id: "operator", orgId: null, role: "operator" };
export const RELAY: ActorIdentity = { id: "anonymous-relay", orgId: null, role: "relay" };

/** Key-value storage in a Map; values are copied in and out, as a real store would. */
class MemoryRepository implements Repository {
  readonly #entries = new Map<string, unknown>();

  async get<T>(key: string): Promise<T | null> {
    return this.#entries.has(key) ? (structuredClone(this.#entries.get(key)) as T) : null;
  }

  async put(key: string, value: unknown): Promise<void> {
    this.#entries.set(key, structuredClone(value));
  }

  async delete(key: string): Promise<void> {
    this.#entries.delete(key);
  }

  async list<T>(prefix: string): Promise<Record<string, T>> {
    return Object.fromEntries(
      [...this.#entries]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, value]) => [key, structuredClone(value) as T]),
    );
  }
}

export interface Member {
  organization: Organization;
  actor: ActorIdentity;
}

const verificationKey = loadVerificationKey();

export class Ledger {
  readonly repo = new MemoryRepository();
  /** The ledger's time in seconds; simulations move it forward by hand. */
  clock = START;
  #sequence = 0;

  static async create(): Promise<Ledger> {
    const ledger = new Ledger();
    await ledger.repo.put(`actor:${OPERATOR.id}`, { ...OPERATOR, name: "Operator", active: true });
    await ledger.repo.put(`actor:${RELAY.id}`, { ...RELAY, name: "Anonymous relay", active: true });
    return ledger;
  }

  /**
   * Submits one command as `actor`, with a fresh sequential request ID. The anonymity floor is 1,
   * so proofs work on the small simulated lots, and two reports on a lot raise a safety signal.
   */
  submit<T extends object = Record<string, unknown>>(
    actor: ActorIdentity,
    command: string,
    payload: Record<string, unknown>,
  ): Promise<CommandReceipt & T> {
    const requestId = `redteam-${String(++this.#sequence).padStart(6, "0")}`;
    const options = {
      now: this.clock,
      network: NETWORK,
      signalThreshold: 2,
      anonymityFloor: 1,
      verificationKey,
    };
    return execute(this.repo, actor, command, payload, requestId, options) as Promise<
      CommandReceipt & T
    >;
  }

  /** Creates an organization of the given type with one staff actor. */
  async member(type: Organization["type"], name: string, region: number): Promise<Member> {
    const { organization } = await this.submit<{ organization: Organization }>(
      OPERATOR,
      "createOrganization",
      { type, name, region },
    );
    const actor: ActorIdentity = {
      id: `${type}-${organization.id}`,
      orgId: organization.id,
      role: type,
    };
    await this.submit(OPERATOR, "registerActor", {
      id: actor.id,
      orgId: organization.id,
      role: type,
      name: `${name} staff`,
    });
    return { organization, actor };
  }

  /** Ships stock from one member to another and has the receiver accept it. */
  async deliver(from: Member, to: Member, lotId: string, quantity: string): Promise<void> {
    const { shipment } = await this.submit<{ shipment: { id: string } }>(from.actor, "ship", {
      lotId,
      toOrgId: to.organization.id,
      quantity,
    });
    await this.submit(to.actor, "receive", { shipmentId: shipment.id, action: "accept" });
  }

  /** Folds a lot's pending fills into its tree, as the API's sealer does. */
  async seal(lotId: string): Promise<void> {
    const pending = await this.repo.list<PendingLeaf>(`pending:${lotId}:`);
    const commitments = Object.values(pending).map((leaf) => leaf.commitment);
    if (commitments.length) await this.submit(RELAY, "seal", { lotId, commitments });
  }

  /** Public leaves of one lot segment, ordered by leaf index, as patients download them. */
  async leaves(lotId: string, segment = 0): Promise<string[]> {
    const listed = await this.repo.list<Leaf>(`leaf:${lotId}:${segment}:`);
    return Object.values(listed)
      .sort((a, b) => a.leafIndex - b.leafIndex)
      .map((leaf) => leaf.commitment);
  }
}

/** One patient's dispense: which secret and nonce index produced the commitment at which leaf. */
export interface PatientDispense {
  secret: bigint;
  index: number;
  leafIndex: number;
  permitSecret: string;
}

export interface RecalledLotWorld {
  ledger: Ledger;
  regulator: Member;
  lot: Lot;
  recall: Recall;
  dispenses: PatientDispense[];
}

/**
 * Manufacturer → distributor → pharmacy supply chain in which one lot is dispensed to the given
 * patients and then recalled. `doses` lists, per patient secret, how many separate dispenses of
 * the lot that patient received; each uses the next commitment index and its own permit.
 */
export async function recalledLot(
  doses: readonly { secret: bigint; count: number }[],
): Promise<RecalledLotWorld> {
  const ledger = await Ledger.create();
  const maker = await ledger.member("manufacturer", "Acme Pharma", 1);
  const distributor = await ledger.member("distributor", "Northwind Distribution", 1);
  const pharmacy = await ledger.member("pharmacy", "Lakeside Pharmacy", 2);
  const prescriber = await ledger.member("prescriber", "City Clinic", 2);
  const regulator = await ledger.member("regulator", "Drug Safety Authority", 1);

  const { lot } = await ledger.submit<{ lot: Lot }>(maker.actor, "registerLot", {
    name: "Amoxicillin 500 mg",
    code: "0093-4155",
    lotNumber: "AMX-2401",
    quantity: "1000",
    expiry: ledger.clock + 365 * DAY,
  });
  await ledger.deliver(maker, distributor, lot.id, "500");
  await ledger.deliver(distributor, pharmacy, lot.id, "200");

  const filled: Omit<PatientDispense, "leafIndex">[] = [];
  for (const { secret, count } of doses) {
    for (let index = 0; index < count; index++) {
      const { permitSecret, holderCommit } = newPermit();
      const { permit } = await ledger.submit<{ permit: Permit }>(prescriber.actor, "issuePermit", {
        code: lot.code,
        quantity: "1",
        expiry: ledger.clock + 30 * DAY,
        holderCommit,
      });
      ledger.clock += 600;
      await ledger.submit(pharmacy.actor, "dispense", {
        lotId: lot.id,
        permitId: permit.id,
        permitSecret,
        quantity: "1",
        commitment: commitmentAt(secret, index).toString(),
      });
      filled.push({ secret, index, permitSecret });
    }
  }
  await ledger.seal(lot.id);
  const leaves = await ledger.leaves(lot.id);
  const dispenses = filled.map((fill) => ({
    ...fill,
    leafIndex: leaves.indexOf(commitmentAt(fill.secret, fill.index).toString()),
  }));

  ledger.clock += DAY;
  const { recall } = await ledger.submit<{ recall: Recall }>(regulator.actor, "recall", {
    lotId: lot.id,
    classification: 1,
    reason: "Out-of-specification dissolution results",
    instructions: "Stop taking this medicine and contact your pharmacy.",
  });
  return { ledger, regulator, lot, recall, dispenses };
}
