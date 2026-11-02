import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { ANONYMITY_FLOOR } from "@lotus/domain";
import { canonical } from "@lotus/domain/crypto";
import type {
  Actor,
  CommandResult,
  DomainOptions,
  Organization,
  PendingLeaf,
  PublicFeed,
  Snapshot,
} from "../types.ts";
import { HttpError } from "../http/errors.ts";
import { ActivityLog } from "../services/activity.ts";
import { appendJournal } from "../storage/database.ts";
import { FabricActivitySource, type CommitAttribution } from "./fabric-activity.ts";
import { FabricConnection, fabricIdentityString } from "./fabric-connection.ts";
import { FireFlyClient } from "./firefly.ts";
import { loadVerificationKey } from "@lotus/zk/artifacts";
import type { FireFlyHealth, Ledger, LedgerStatus } from "./types.ts";

const STATUS_TTL_MS = 5_000;
const FEED_TTL_MS = 5_000;
const MVCC_READ_CONFLICT = 11;
const MAX_COMMIT_ATTEMPTS = 6;
const RETRY_SPREAD_MS = 1_200;

/** Moves permit secrets out of the public payload; they travel only as transient data. */
function splitCredentials(payload: Record<string, unknown>) {
  const publicPayload = structuredClone(payload) as Record<string, any>;
  const credentials: Record<string, string> = {};
  if (publicPayload.permitSecret) {
    credentials.credential = publicPayload.permitSecret;
    delete publicPayload.permitSecret;
  }
  const items: Record<string, any>[] = Array.isArray(publicPayload.items)
    ? publicPayload.items
    : [];
  items.forEach((item, index) => {
    if (item?.permitSecret) {
      credentials[String(index)] = item.permitSecret;
      delete item.permitSecret;
    }
  });
  return { publicPayload, credentials };
}

/** Turns a chaincode or gateway failure into a client-safe error. */
const failureText = (error: any): string =>
  Array.isArray(error?.details)
    ? error.details.map((d: { message: string }) => d.message).join(" ")
    : String(error?.message ?? "");

/**
 * Two commands touched the same key in one block, so Fabric invalidated the later one and wrote
 * nothing. Gateway reports validation code 11, FireFly reports the code's name.
 */
const isReadConflict = (error: any) =>
  error?.code === MVCC_READ_CONFLICT || /MVCC_READ_CONFLICT/.test(failureText(error));

function translateFailure(error: any): Error {
  if (isReadConflict(error))
    return new HttpError(
      503,
      "LEDGER_BUSY",
      "This lot is busy with other fills and nothing was recorded. Try again in a moment.",
    );
  const messages = failureText(error);
  const found = messages.match(/\b([A-Z][A-Z_]{3,})\((\d{3})\): ([^\n]+)/);
  if (found) return new HttpError(Number(found[2]), found[1]!, found[3]!);
  if (error?.code === "FIREFLY_UNAVAILABLE") return error;
  return new HttpError(
    503,
    "COMMIT_UNKNOWN",
    "Fabric confirmation is unavailable. Retry this same operation without changing its details to reconcile the first attempt.",
  );
}

/**
 * A conflicting command wrote nothing, so resubmitting it is safe. Jitter stops the commands that
 * collided from colliding again in the next block.
 */
async function retryReadConflicts<T>(submit: (attempt: number) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await submit(attempt);
    } catch (error) {
      if (attempt >= MAX_COMMIT_ATTEMPTS || !isReadConflict(error)) throw error;
      await delay(Math.random() * RETRY_SPREAD_MS * attempt);
    }
  }
}

/**
 * The Fabric ledger. Commands go through FireFly when it is configured, except those
 * carrying permit secrets, which go through the Fabric Gateway as transient data so
 * no secret is stored in FireFly's operation history. A Fabric failure is reported to
 * the caller and is never retried against another ledger.
 */
export class FabricLedger implements Ledger {
  readonly mode = "fabric" as const;
  readonly transport: "firefly" | "fabric-gateway";
  readonly options: DomainOptions;
  readonly activity = new ActivityLog();
  readonly connection: FabricConnection;
  readonly firefly: FireFlyClient | null;
  private readonly db: DatabaseSync;
  private readonly source: FabricActivitySource;
  private readonly orgNames = new Map<string, string>();
  private enrollmentQueue: Promise<unknown> = Promise.resolve();
  private cachedFeed: { at: number; value: Promise<PublicFeed> } | null = null;
  private cachedStatus: {
    at: number;
    value: Promise<Omit<LedgerStatus, "ipfs" | "checkedAt">>;
  } | null = null;

  constructor(db: DatabaseSync, gatewayConfigPath: string, fireflyConfigPath: string | null) {
    this.db = db;
    this.connection = new FabricConnection(gatewayConfigPath);
    this.firefly = fireflyConfigPath ? new FireFlyClient(fireflyConfigPath, this.connection) : null;
    this.transport = this.firefly ? "firefly" : "fabric-gateway";
    this.options = {
      network: this.connection.config.network,
      signalThreshold: 3,
      anonymityFloor: ANONYMITY_FLOOR,
      verificationKey: loadVerificationKey(),
    };
    this.source = new FabricActivitySource({
      log: this.activity,
      connection: this.connection,
      firefly: this.firefly,
      attribute: this.attribute,
    });
    this.source.start();
  }

  get config() {
    return this.connection.config;
  }

  async run(actor: Actor, command: string, payload: Record<string, unknown>, requestId: string) {
    const { publicPayload, credentials } = splitCredentials(payload);
    const { firefly } = this;
    try {
      const result = await retryReadConflicts((attempt) =>
        firefly && Object.keys(credentials).length === 0
          ? this.runThroughFireFly(
              firefly,
              actor,
              command,
              payload,
              publicPayload,
              requestId,
              attempt,
            )
          : this.runThroughGateway(actor, command, publicPayload, credentials, requestId),
      );
      this.cachedFeed = null;
      appendJournal(this.db, {
        requestId,
        actorId: actor.id,
        command,
        result,
        at: result.committedAt,
      });
      return result;
    } catch (error) {
      throw translateFailure(error);
    }
  }

  private async runThroughFireFly(
    firefly: FireFlyClient,
    actor: Actor,
    command: string,
    payload: Record<string, unknown>,
    publicPayload: Record<string, unknown>,
    requestId: string,
    attempt: number,
  ): Promise<CommandResult> {
    const expectedDigest = createHash("sha256")
      .update(
        canonical({
          actor: { id: actor.id, orgId: actor.orgId, role: actor.role },
          command,
          payload,
        }),
      )
      .digest("hex");
    // The lookup binds the request id to its content digest and its actor, so a retry
    // never returns another request's result for changed arguments.
    const lookup = () => firefly.call(actor, "CommandResult", { requestId, expectedDigest });
    let committed = await lookup();
    if (!committed.found) {
      const operation = await firefly.call(
        actor,
        "Execute",
        { requestId, command, publicJson: JSON.stringify(publicPayload) },
        true,
        // FireFly keeps idempotency keys forever, so a resubmission needs its own. The request id
        // inside the command is what stops a double commit on the ledger.
        `${requestId}-${expectedDigest.slice(0, 20)}-${attempt}`,
      );
      if (operation.status !== "Succeeded") {
        if (/MVCC_READ_CONFLICT/.test(String(operation.error)))
          throw new Error("MVCC_READ_CONFLICT");
        throw new HttpError(503, "COMMIT_UNKNOWN", "FireFly has not confirmed the Fabric commit.");
      }
      committed = await lookup();
    }
    if (!committed.found)
      throw new HttpError(503, "COMMIT_UNKNOWN", "Fabric command result is not yet available.");
    return committed.result;
  }

  private async runThroughGateway(
    actor: Actor,
    command: string,
    publicPayload: Record<string, unknown>,
    credentials: Record<string, string>,
    requestId: string,
  ): Promise<CommandResult> {
    const contract = await this.connection.contract(actor);
    const result = await contract.submit("Execute", {
      arguments: [requestId, command, JSON.stringify(publicPayload)],
      transientData: { credentials: JSON.stringify(credentials) },
    });
    return JSON.parse(Buffer.from(result).toString());
  }

  private async evaluate<T>(
    actor: Actor,
    method: string,
    args: Record<string, string> = {},
  ): Promise<T> {
    if (this.firefly) return this.firefly.call<T>(actor, method, args);
    const bytes = await (
      await this.connection.contract(actor)
    ).evaluateTransaction(method, ...Object.values(args));
    return JSON.parse(Buffer.from(bytes).toString());
  }

  snapshot(actor: Actor) {
    return this.evaluate<Snapshot>(actor, "Snapshot");
  }

  /**
   * Every patient polls the same bytes, and the chaincode has to scan the ledger to build them, so
   * one read serves them all for a few seconds. A commit through this API clears it.
   */
  publicFeed() {
    if (!this.cachedFeed || Date.now() - this.cachedFeed.at > FEED_TTL_MS) {
      const value = this.evaluate<PublicFeed>(this.config.publicReader, "PublicFeed");
      const entry = { at: Date.now(), value };
      this.cachedFeed = entry;
      value.catch(() => {
        if (this.cachedFeed === entry) this.cachedFeed = null;
      });
    }
    return this.cachedFeed.value;
  }

  pendingFills() {
    return this.evaluate<PendingLeaf[]>(this.config.publicReader, "PendingFills");
  }

  get<T>(key: string, actor: Actor = this.config.publicReader) {
    return this.evaluate<T | null>(actor, "PublicObject", { key });
  }

  publicReader(): Actor {
    return this.config.publicReader;
  }

  async prepareOperatorSetup(): Promise<string> {
    const reader = this.config.publicReader;
    if (reader.role !== "operator" || reader.orgId !== null)
      throw new HttpError(
        503,
        "FABRIC_BOOTSTRAP_REQUIRED",
        "First-run identity must be an enrolled operator.",
      );
    const state = await this.snapshot(reader);
    if (
      state.organizations.length ||
      state.lots.length ||
      state.receipts.length ||
      state.permits.length
    )
      throw new HttpError(
        409,
        "PROFILE_IN_USE",
        "This Fabric profile already has business state. Restore its authorized staff database.",
      );
    return reader.id;
  }

  /** Enrolls an unused certificate from the pool for the actor, one enrollment at a time. */
  enrollIdentity(operator: Actor, actor: Actor): Promise<void> {
    const task = this.enrollmentQueue.then(async () => {
      if (this.config.identities[actor.id]) return;
      const used = new Set(Object.values(this.config.identities).map((i) => i.certificate));
      const msp = ["manufacturer", "distributor"].includes(actor.role) ? "Org2MSP" : "Org1MSP";
      const identity = this.config.identityPool?.find(
        (i) => i.mspId === msp && !used.has(i.certificate),
      );
      if (!identity)
        throw new HttpError(
          503,
          "ENROLLMENT_REQUIRED",
          "No unused local enrollment certificate remains. Configure a separately enrolled identity for this actor.",
        );
      const contract = await this.connection.contract(operator);
      await contract.submitTransaction(
        "EnrollIdentity",
        identity.mspId,
        fabricIdentityString(identity.certificate),
        actor.id,
      );
      this.connection.saveIdentity(actor.id, identity);
    });
    this.enrollmentQueue = task.catch(() => {});
    return task;
  }

  /** The operator's actor is created on the channel when the network is bootstrapped. */
  async recordActor(): Promise<void> {}

  height() {
    return this.connection.height();
  }

  status() {
    if (!this.cachedStatus || Date.now() - this.cachedStatus.at > STATUS_TTL_MS)
      this.cachedStatus = { at: Date.now(), value: this.readStatus() };
    return this.cachedStatus.value;
  }

  private async readStatus() {
    const [height, peers, firefly] = await Promise.all([
      this.height().catch(() => 0),
      this.connection.peerStatus(),
      this.firefly ? this.fireflyStatus(this.firefly) : Promise.resolve(undefined),
    ]);
    return {
      mode: this.mode,
      network: this.options.network,
      channel: this.config.channel,
      chaincode: this.config.chaincode,
      height,
      peers,
      ...(firefly ? { firefly } : {}),
    };
  }

  private async fireflyStatus(firefly: FireFlyClient) {
    const namespaces = firefly.namespaces();
    const up = await Promise.all(namespaces.map((namespace) => firefly.namespaceUp(namespace)));
    return { status: up.every(Boolean) ? ("up" as const) : ("down" as const), namespaces };
  }

  async fireflyHealth(): Promise<FireFlyHealth> {
    if (!this.firefly) return { configured: false, connected: false };
    try {
      await this.firefly.health();
      return { configured: true, connected: true };
    } catch (error) {
      return { configured: true, connected: false, error: (error as Error).message };
    }
  }

  /** Attribution from this API's own journal and staff directory, when it submitted the request. */
  private readonly attribute: CommitAttribution = async (requestId, _command, txId) => {
    // The Fabric transaction id only exists once the commit is seen, so the audit journal gets it
    // here. A commit seen before its journal entry is picked up by the next poll.
    this.db
      .prepare("UPDATE journal SET txId=? WHERE requestId=? AND txId IS NULL")
      .run(txId, requestId);
    const row = this.db
      .prepare(
        "SELECT journal.actorId AS actorId, journal.at AS at, users.role AS role, users.orgId AS orgId FROM journal LEFT JOIN users ON users.id = journal.actorId WHERE journal.requestId=?",
      )
      .get(requestId) as
      { actorId: string; at: number; role: string | null; orgId: string | null } | undefined;
    if (!row) return {};
    const actorRole = row.actorId === "anonymous-relay" ? "relay" : (row.role ?? undefined);
    const orgName = row.orgId ? await this.organizationName(row.orgId) : undefined;
    return { actorRole, orgName, at: row.at * 1000 };
  };

  private async organizationName(orgId: string): Promise<string | undefined> {
    if (!this.orgNames.has(orgId)) {
      const org = await this.get<Organization>(`org:${orgId}`).catch(() => null);
      if (org?.name) this.orgNames.set(orgId, org.name);
    }
    return this.orgNames.get(orgId);
  }

  async close() {
    await this.source.close();
    await this.enrollmentQueue;
    this.connection.close();
  }
}
