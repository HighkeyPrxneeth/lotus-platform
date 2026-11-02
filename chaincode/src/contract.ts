import { Contract, type Context } from "fabric-contract-api";
import {
  ANONYMITY_FLOOR,
  execute,
  publicFeed,
  publicLot,
  snapshot,
  type Actor,
  type CommandReceipt,
  type CommandRecord,
  type LedgerDocument,
  type Lot,
  type Organization,
  type PendingLeaf,
} from "@lotus/domain";
import type { DomainError } from "@lotus/domain";
import { loadVerificationKey } from "@lotus/zk/artifacts";
import { FabricRepository } from "./repository.ts";

/** Only this cryptogen identity may initialise a development network. */
const BOOTSTRAP_MSP = "Org1MSP";
const BOOTSTRAP_ADMIN_CN = "CN=Admin@org1.example.com";
const PUBLIC_PREFIXES = ["lot:", "org:", "document:"];

const verificationKey = loadVerificationKey();

interface Configuration {
  network: string;
  signalThreshold: number;
  anonymityFloor: number;
}

const identityKey = (ctx: Context) =>
  `identity:${ctx.clientIdentity.getMSPID()}:${ctx.clientIdentity.getID()}`;

/** Fabric orders transactions by the proposal timestamp, so it is the only deterministic clock. */
const txSeconds = (ctx: Context) => Number(ctx.stub.getTxTimestamp().seconds.toString());

/** Resolves the calling certificate to its active LOTUS actor. Not a transaction function. */
async function callerActor(ctx: Context, repo: FabricRepository): Promise<Actor> {
  const mapping = await repo.get<{ actorId: string }>(identityKey(ctx));
  if (!mapping) throw new Error("Identity is not enrolled as a LOTUS actor.");
  const actor = await repo.get<Actor>(`actor:${mapping.actorId}`);
  if (!actor?.active) throw new Error("Actor is revoked.");
  return actor;
}

async function configuration(repo: FabricRepository): Promise<Configuration> {
  const config = await repo.get<Configuration>("configuration");
  if (!config) throw new Error("Network is not bootstrapped.");
  return { ...config, anonymityFloor: config.anonymityFloor ?? ANONYMITY_FLOOR };
}

/** Moves permit secrets from transient data into the payload so they never reach the ledger. */
function withCredentials(ctx: Context, publicJson: string) {
  const payload = JSON.parse(publicJson);
  const transient = ctx.stub.getTransient().get("credentials");
  const credentials: Record<string, string> = transient
    ? JSON.parse(Buffer.from(transient).toString())
    : {};
  if (credentials.credential) payload.permitSecret = credentials.credential;
  const items: Record<string, unknown>[] = payload.items ?? [];
  items.forEach((item, index) => {
    const secret = credentials[String(index)];
    if (secret) item.permitSecret = secret;
  });
  return payload;
}

export class Lotus extends Contract {
  constructor() {
    super("Lotus");
  }

  async Bootstrap(ctx: Context, network: string, operatorId: string) {
    const repo = new FabricRepository(ctx.stub);
    if (await repo.get("configuration")) throw new Error("Network is already bootstrapped.");
    if (
      ctx.clientIdentity.getMSPID() !== BOOTSTRAP_MSP ||
      !ctx.clientIdentity.getID().includes(BOOTSTRAP_ADMIN_CN)
    )
      throw new Error("Bootstrap requires the designated Org1 administrator.");
    await repo.put("configuration", {
      network,
      signalThreshold: 3,
      anonymityFloor: ANONYMITY_FLOOR,
    } satisfies Configuration);
    await repo.put(identityKey(ctx), { actorId: operatorId });
    await repo.put(`actor:${operatorId}`, {
      id: operatorId,
      role: "operator",
      orgId: null,
      name: "Consortium operator",
      active: true,
    } satisfies Actor);
    await repo.put("actor:anonymous-relay", {
      id: "anonymous-relay",
      role: "relay",
      orgId: null,
      name: "Anonymous relay",
      active: true,
    } satisfies Actor);
    return { network, operatorId };
  }

  async EnrollIdentity(ctx: Context, mspId: string, identityId: string, actorId: string) {
    const repo = new FabricRepository(ctx.stub);
    const operator = await callerActor(ctx, repo);
    if (operator.role !== "operator") throw new Error("Operator authority required.");
    if (!(await repo.get(`actor:${actorId}`)))
      throw new Error("Register the actor before enrolling its certificate.");
    const key = `identity:${mspId}:${identityId}`;
    if (await repo.get(key)) throw new Error("Certificate is already assigned.");
    await repo.put(key, { actorId });
    return { actorId, mspId };
  }

  async Execute(ctx: Context, requestId: string, command: string, publicJson: string) {
    const repo = new FabricRepository(ctx.stub);
    const actor = await callerActor(ctx, repo);
    const config = await configuration(repo);
    const payload = withCredentials(ctx, publicJson);
    let result: CommandReceipt;
    try {
      result = await execute(repo, actor, command, payload, requestId, {
        ...config,
        now: txSeconds(ctx),
        verificationKey,
      });
    } catch (error) {
      const { code, message, status } = error as DomainError;
      // Clients parse "CODE(status): message" out of the endorsement error to recover the rule.
      throw new Error(`${code || "REQUEST_FAILED"}(${status ?? 400}): ${message}`);
    }
    ctx.stub.setEvent(
      "LotusCommitted",
      Buffer.from(JSON.stringify({ requestId, command, events: result.events })),
    );
    return result;
  }

  async Snapshot(ctx: Context) {
    const repo = new FabricRepository(ctx.stub);
    const actor = await callerActor(ctx, repo);
    return snapshot(repo, actor);
  }

  async CommandResult(ctx: Context, requestId: string, expectedDigest: string) {
    const repo = new FabricRepository(ctx.stub);
    const actor = await callerActor(ctx, repo);
    const record = await repo.get<CommandRecord>(`command:${requestId}`);
    if (!record) return { found: false };
    if (record.actorId !== actor.id)
      throw new Error("FORBIDDEN(403): This command belongs to another actor.");
    if (record.digest !== expectedDigest)
      throw new Error(
        "IDEMPOTENCY_CONFLICT(409): That request ID already belongs to different content.",
      );
    return { found: true, result: record.result };
  }

  async PublicFeed(ctx: Context) {
    const repo = new FabricRepository(ctx.stub);
    await callerActor(ctx, repo);
    const config = await configuration(repo);
    return publicFeed(repo, {
      network: config.network,
      anonymityFloor: config.anonymityFloor,
      checkedAt: txSeconds(ctx) * 1000,
    });
  }

  async PendingFills(ctx: Context) {
    const repo = new FabricRepository(ctx.stub);
    await callerActor(ctx, repo);
    return Object.values(await repo.list<PendingLeaf>("pending:"));
  }

  async PublicObject(ctx: Context, key: string) {
    const repo = new FabricRepository(ctx.stub);
    const actor = await callerActor(ctx, repo);
    if (!PUBLIC_PREFIXES.some((prefix) => key.startsWith(prefix)))
      throw new Error("Object is not public.");
    if (key.startsWith("lot:")) {
      const lot = await repo.get<Lot>(key);
      if (!lot) return null;
      const manufacturer = await repo.get<Organization>(`org:${lot.manufacturerId}`);
      return publicLot(lot, manufacturer ? [manufacturer] : []);
    }
    const data = await repo.get<LedgerDocument>(key);
    if (
      key.startsWith("document:") &&
      data &&
      !data.public &&
      data.ownerOrgId !== actor.orgId &&
      !["regulator", "auditor"].includes(actor.role)
    )
      throw new Error("Document is restricted.");
    return data;
  }
}

export const contracts = [Lotus];
