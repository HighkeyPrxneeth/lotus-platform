/** A test ledger with ready-made organizations, lots and permits, driven only through `execute`. */
import { commitmentAt, newPatientSecret, newPermit } from "@lotus/zk";
import { loadVerificationKey } from "@lotus/zk/artifacts";
import {
  execute,
  type ActorIdentity,
  type CommandReceipt,
  type DispenseReceipt,
  type ExecuteOptions,
  type Lot,
  type Organization,
  type PendingLeaf,
  type Permit,
  type Recall,
  type Shipment,
  type Stock,
  type TreeSegment,
} from "../../src/index.ts";
import { MemoryRepository } from "./memory-repository.ts";

export const NOW = 1_800_000_000;
export const DAY = 86_400;
export const NETWORK = "lotus-test";

const verificationKey = loadVerificationKey();

export const OPERATOR: ActorIdentity = { id: "operator", orgId: null, role: "operator" };
export const RELAY: ActorIdentity = { id: "anonymous-relay", orgId: null, role: "relay" };

type OrganizationType = Organization["type"];

export interface Member {
  organization: Organization;
  actor: ActorIdentity;
}

interface IssuedPermit {
  permit: Permit;
  permitSecret: string;
}

/**
 * A ledger with an operator, the anonymous relay and helpers that drive it only through
 * `execute`, so every test exercises the real command path.
 */
export class World {
  readonly repo = new MemoryRepository();
  clock = NOW;
  #sequence = 0;

  static async create(): Promise<World> {
    const world = new World();
    await world.repo.put(`actor:${OPERATOR.id}`, { ...OPERATOR, name: "Operator", active: true });
    await world.repo.put(`actor:${RELAY.id}`, { ...RELAY, name: "Anonymous relay", active: true });
    return world;
  }

  options(overrides: Partial<ExecuteOptions> = {}): ExecuteOptions {
    return {
      now: this.clock,
      network: NETWORK,
      signalThreshold: 2,
      anonymityFloor: 1,
      verificationKey,
      ...overrides,
    };
  }

  nextRequestId(): string {
    return `request-${String(++this.#sequence).padStart(6, "0")}`;
  }

  /** Runs a command; `T` names the result fields the caller expects back. */
  run<T extends object = Record<string, unknown>>(
    actor: ActorIdentity,
    command: string,
    payload: Record<string, unknown>,
    requestId = this.nextRequestId(),
  ): Promise<CommandReceipt & T> {
    return execute(this.repo, actor, command, payload, requestId, this.options()) as Promise<
      CommandReceipt & T
    >;
  }

  async member(type: OrganizationType, name: string, region = 1): Promise<Member> {
    const { organization } = await this.run<{ organization: Organization }>(
      OPERATOR,
      "createOrganization",
      {
        type,
        name,
        region,
      },
    );
    const actor: ActorIdentity = {
      id: `${type}-${organization.id}`,
      orgId: organization.id,
      role: type,
    };
    await this.run(OPERATOR, "registerActor", {
      id: actor.id,
      orgId: organization.id,
      role: type,
      name: `${name} staff`,
    });
    return { organization, actor };
  }

  async registerLot(maker: Member, overrides: Record<string, unknown> = {}): Promise<Lot> {
    const { lot } = await this.run<{ lot: Lot }>(maker.actor, "registerLot", {
      name: "Amoxicillin 500 mg",
      code: "0093-4155",
      lotNumber: "AMX-2401",
      quantity: "1000",
      expiry: this.clock + 365 * DAY,
      ...overrides,
    });
    return lot;
  }

  async ship(
    from: Member,
    to: Member,
    lotId: string,
    quantity: string,
    extra: Record<string, unknown> = {},
  ): Promise<Shipment> {
    const { shipment } = await this.run<{ shipment: Shipment }>(from.actor, "ship", {
      lotId,
      toOrgId: to.organization.id,
      quantity,
      ...extra,
    });
    return shipment;
  }

  async resolve(
    recipient: Member,
    shipmentId: string,
    action: "accept" | "reject",
  ): Promise<Shipment> {
    const { shipment } = await this.run<{ shipment: Shipment }>(recipient.actor, "receive", {
      shipmentId,
      action,
    });
    return shipment;
  }

  async deliver(from: Member, to: Member, lotId: string, quantity: string): Promise<void> {
    const shipment = await this.ship(from, to, lotId, quantity);
    await this.resolve(to, shipment.id, "accept");
  }

  async issuePermit(
    prescriber: Member,
    quantity: string,
    code = "0093-4155",
  ): Promise<IssuedPermit> {
    const { permitSecret, holderCommit } = newPermit();
    const { permit } = await this.run<{ permit: Permit }>(prescriber.actor, "issuePermit", {
      code,
      quantity,
      expiry: this.clock + 30 * DAY,
      holderCommit,
    });
    return { permit, permitSecret };
  }

  /** Folds every pending fill of a lot into its tree and returns the new root. */
  async seal(lotId: string): Promise<string | undefined> {
    const pending = await this.repo.list<PendingLeaf>(`pending:${lotId}:`);
    const commitments = Object.values(pending).map((leaf) => leaf.commitment);
    if (commitments.length) await this.run(RELAY, "seal", { lotId, commitments });
    return (await this.repo.get<TreeSegment>(`tree:${lotId}:0`))?.root;
  }

  async dispense(
    pharmacy: Member,
    lotId: string,
    issued: IssuedPermit,
    quantity: string,
    commitment: bigint = commitmentAt(newPatientSecret(), 0),
  ): Promise<DispenseReceipt> {
    const { receipt } = await this.run<{ receipt: DispenseReceipt }>(pharmacy.actor, "dispense", {
      lotId,
      permitId: issued.permit.id,
      permitSecret: issued.permitSecret,
      quantity,
      commitment: commitment.toString(),
    });
    return receipt;
  }

  async recall(regulator: Member, lotId: string): Promise<Recall> {
    const { recall } = await this.run<{ recall: Recall }>(regulator.actor, "recall", {
      lotId,
      classification: 1,
      reason: "Out-of-specification dissolution results",
      instructions: "Stop taking this medicine and contact your pharmacy.",
    });
    return recall;
  }

  async stock(lotId: string, member: Member): Promise<Stock | null> {
    return this.repo.get<Stock>(`stock:${lotId}:${member.organization.id}`);
  }

  async entity<T>(key: string): Promise<T | null> {
    return this.repo.get<T>(key);
  }
}

/** Manufacturer → distributor → pharmacy supply chain with a prescriber and a regulator. */
export async function supplyChain(world: World) {
  const maker = await world.member("manufacturer", "Acme Pharma", 1);
  const distributor = await world.member("distributor", "Northwind Distribution", 1);
  const pharmacy = await world.member("pharmacy", "Lakeside Pharmacy", 2);
  const prescriber = await world.member("prescriber", "City Clinic", 2);
  const regulator = await world.member("regulator", "Drug Safety Authority", 1);
  return { maker, distributor, pharmacy, prescriber, regulator };
}

/** A supply chain where the pharmacy has accepted `stocked` units of one lot. */
export async function stockedPharmacy(world: World, stocked = "200") {
  const chain = await supplyChain(world);
  const lot = await world.registerLot(chain.maker);
  await world.deliver(chain.maker, chain.distributor, lot.id, "500");
  await world.deliver(chain.distributor, chain.pharmacy, lot.id, stocked);
  return { ...chain, lot };
}
