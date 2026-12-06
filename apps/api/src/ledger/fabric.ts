// The Fabric ledger: commits LOTUS commands to the Lotus chaincode (the smart contract on a
// Hyperledger Fabric channel) and reads state back from it. Commands travel through FireFly
// or the Fabric Gateway; this file also retries commands that lost a write conflict, turns
// chaincode failures into HTTP errors, caches the reads every patient repeats, and gives
// newly invited staff their Fabric identities.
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
import { RELAY_ACTOR } from "./local.ts";
import { loadVerificationKey } from "@lotus/zk/artifacts";
import type { FireFlyHealth, Ledger, LedgerStatus } from "./types.ts";

/** How long one status read is reused. */
const STATUS_TTL_MS = 5_000;
/** How long one public feed read is reused. */
const FEED_TTL_MS = 5_000;
/** Fabric's validation code for MVCC_READ_CONFLICT (see isReadConflict). */
const MVCC_READ_CONFLICT = 11;
const MAX_COMMIT_ATTEMPTS = 6;
/** Before attempt n + 1, wait a random time up to n times this many milliseconds. */
const RETRY_SPREAD_MS = 1_200;

/**
 * A rule failure from the chaincode, which reports it as "CODE(status): message", for
 * example "LOT_RECALLED(409): ..." (see Execute in chaincode/src/contract.ts). The groups
 * are 1 the code (capitals and underscores, at least four characters), 2 the three-digit
 * HTTP status, and 3 the message up to the end of the line.
 */
const CHAINCODE_ERROR = /\b([A-Z][A-Z_]{3,})\((\d{3})\): ([^\n]+)/;

type LedgerHealth = Omit<LedgerStatus, "ipfs" | "checkedAt">;

/** What the chaincode's CommandResult answers: the stored result, if the request committed. */
type StoredCommand = { found: false } | { found: true; result: CommandResult };

/** The part of FireFly's operation record that says whether an invoke succeeded. */
interface FireFlyOperation {
  status: string;
  error?: unknown;
}

/** One command, ready to submit, with its permit secrets already separated out. */
interface PreparedCommand {
  actor: Actor;
  command: string;
  requestId: string;
  /** The payload as the client sent it. */
  payload: Record<string, unknown>;
  /** The payload without permit secrets: what is written to the ledger. */
  publicPayload: Record<string, unknown>;
  /** Permit secrets, sent only as transient data. Empty when the command carries none. */
  credentials: Record<string, string>;
}

/**
 * Moves permit secrets out of the public payload; they travel only as transient data
 * (arguments the peers see while running the transaction but never write to a block).
 * A permit secret is what a patient shows at the pharmacy counter to prove they hold the
 * prescription. It is keyed "credential" when the payload carries one (dispense,
 * transferPermit), or by item index for a batch.
 * structuredClone makes a deep copy, so the caller's payload is left as it was.
 */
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

/**
 * All the error text a failure carries. A Gateway error lists one detail per peer that
 * refused the transaction, and the chaincode's own message is inside those details.
 */
const failureText = (error: any): string =>
  Array.isArray(error?.details)
    ? error.details.map((detail: { message: string }) => detail.message).join(" ")
    : String(error?.message ?? "");

/**
 * An MVCC conflict (multi-version concurrency control): two commands touched the same key in
 * one block, so Fabric invalidated the later one and wrote nothing. Gateway reports
 * validation code 11, FireFly reports the code's name.
 */
const isReadConflict = (error: any) =>
  error?.code === MVCC_READ_CONFLICT || /MVCC_READ_CONFLICT/.test(failureText(error));

/**
 * Refusals of the caller's own identity (its certificate is not enrolled, or its actor is
 * revoked), as opposed to refusals of what it asked for.
 */
const IDENTITY_REFUSALS = new Set(["UNKNOWN_IDENTITY", "ACTOR_REVOKED"]);

const isIdentityRefusal = (error: unknown) =>
  error instanceof HttpError && IDENTITY_REFUSALS.has(error.code);

/**
 * A chaincode rule failure or refusal ("CODE(status): message", found in the error's text or
 * details) as an HttpError with that status and code. Any other failure is returned unchanged:
 * the caller decides what it means. Used for reads, and inside translateFailure.
 */
export function translateChaincodeError(error: unknown): unknown {
  const refusal = failureText(error).match(CHAINCODE_ERROR);
  if (!refusal) return error;
  const [, code, status, message] = refusal;
  return new HttpError(Number(status), code!, message!);
}

/**
 * Turns a failure into an error that is safe to show the client: a lost conflict becomes
 * LEDGER_BUSY, a chaincode rule failure keeps its own code and status, FireFly being
 * unreachable passes through, and anything else becomes COMMIT_UNKNOWN (the command may or
 * may not have committed, and retrying the same request finds out safely).
 */
function translateFailure(error: any): Error {
  if (isReadConflict(error))
    return new HttpError(
      503,
      "LEDGER_BUSY",
      "This lot is busy with other fills and nothing was recorded. Try again in a moment.",
    );
  const ruleFailure = translateChaincodeError(error);
  if (ruleFailure instanceof HttpError) return ruleFailure;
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
 * SHA-256 of who sent a command and what it contains. The chaincode stores the same digest
 * with each command's result, and CommandResult returns a stored result only when they match.
 */
function commandDigest(actor: Actor, command: string, payload: Record<string, unknown>): string {
  return createHash("sha256")
    .update(
      canonical({
        actor: { id: actor.id, orgId: actor.orgId, role: actor.role },
        command,
        payload,
      }),
    )
    .digest("hex");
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
  /** Organization names already looked up, by organization id. */
  private readonly orgNames = new Map<string, string>();
  /** The end of the enrollment queue (see enrollIdentity). */
  private enrollmentQueue: Promise<unknown> = Promise.resolve();
  /** Pool certificates the ledger reported as already assigned; they are never offered again. */
  private readonly takenCertificates = new Set<string>();
  private cachedFeed: { at: number; value: Promise<PublicFeed> } | null = null;
  private cachedStatus: { at: number; value: Promise<LedgerHealth> } | null = null;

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

  /** Commits one command, resubmitting it after write conflicts, and journals the result. */
  async run(actor: Actor, command: string, payload: Record<string, unknown>, requestId: string) {
    const { publicPayload, credentials } = splitCredentials(payload);
    const prepared = { actor, command, requestId, payload, publicPayload, credentials };
    try {
      const result = await retryReadConflicts((attempt) => this.submit(prepared, attempt));
      // The commit may change what the public feed shows, so the next read fetches it fresh.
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
      const translated = translateFailure(error);
      // The relay is the API's own identity: a refusal of the relay itself (not enrolled,
      // revoked) means the server is misconfigured, so it stays a server fault, which is logged.
      if (actor.id === RELAY_ACTOR.id && isIdentityRefusal(translated)) throw error;
      throw translated;
    }
  }

  /**
   * Picks the route for one attempt. A command carrying permit secrets goes through the
   * Gateway, which can send them as transient data; FireFly would keep them in its
   * operation history. Everything else goes through FireFly when it is configured.
   */
  private submit(prepared: PreparedCommand, attempt: number): Promise<CommandResult> {
    const hasSecrets = Object.keys(prepared.credentials).length > 0;
    if (this.firefly && !hasSecrets) return this.runThroughFireFly(this.firefly, prepared, attempt);
    return this.runThroughGateway(prepared);
  }

  /**
   * Commits through FireFly in a way that is safe to repeat. It first asks the chaincode
   * whether this request already committed; only if not does it submit Execute, and then it
   * reads the stored result back.
   */
  private async runThroughFireFly(
    firefly: FireFlyClient,
    { actor, command, requestId, payload, publicPayload }: PreparedCommand,
    attempt: number,
  ): Promise<CommandResult> {
    const expectedDigest = commandDigest(actor, command, payload);
    // The lookup binds the request id to its content digest and its actor, so a retry
    // never returns another request's result for changed arguments.
    const lookup = () =>
      firefly.query<StoredCommand>(actor, "CommandResult", { requestId, expectedDigest });
    let committed = await lookup();
    if (!committed.found) {
      // FireFly keeps idempotency keys forever, so a resubmission needs its own. The request id
      // inside the command is what stops a double commit on the ledger.
      const idempotencyKey = `${requestId}-${expectedDigest.slice(0, 20)}-${attempt}`;
      const operation = await firefly.invoke<FireFlyOperation>(
        actor,
        "Execute",
        { requestId, command, publicJson: JSON.stringify(publicPayload) },
        { idempotencyKey },
      );
      if (operation.status !== "Succeeded") {
        // Thrown as a plain conflict so retryReadConflicts submits the command again.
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

  /**
   * Commits through the Fabric Gateway: peers endorse Execute (run it and sign the result),
   * the transaction is ordered into a block, and the Gateway's contract.submit() waits until
   * that block commits.
   * Permit secrets ride along as transient data.
   */
  private async runThroughGateway({
    actor,
    command,
    requestId,
    publicPayload,
    credentials,
  }: PreparedCommand): Promise<CommandResult> {
    const contract = await this.connection.contract(actor);
    const result = await contract.submit("Execute", {
      arguments: [requestId, command, JSON.stringify(publicPayload)],
      transientData: { credentials: JSON.stringify(credentials) },
    });
    return JSON.parse(Buffer.from(result).toString());
  }

  /**
   * Runs a read-only chaincode function and parses its JSON answer: through FireFly's query
   * when it is configured, else the Gateway's evaluate. Neither writes to the ledger.
   */
  private async evaluate<T>(
    actor: Actor,
    method: string,
    args: Record<string, string> = {},
  ): Promise<T> {
    try {
      if (this.firefly) return await this.firefly.query<T>(actor, method, args);
      const contract = await this.connection.contract(actor);
      const bytes = await contract.evaluateTransaction(method, ...Object.values(args));
      return JSON.parse(Buffer.from(bytes).toString());
    } catch (error) {
      // A refusal (for example a restricted document) keeps its status, as on the local ledger.
      // Only a refusal of the API's own public reader itself (not enrolled, revoked) means the
      // server is misconfigured; that stays a server fault, which is logged.
      const translated = translateChaincodeError(error);
      if (actor.id === this.config.publicReader.id && isIdentityRefusal(translated)) throw error;
      throw translated;
    }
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
      const cacheEntry = { at: Date.now(), value };
      this.cachedFeed = cacheEntry;
      // A failed read is not kept, so the next request tries again at once.
      value.catch(() => {
        if (this.cachedFeed === cacheEntry) this.cachedFeed = null;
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

  /**
   * First-run setup on Fabric reuses the operator identity enrolled when the network was
   * created (the public reader), and only on a channel with no business records yet.
   */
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

  /**
   * Gives a newly invited staff member a Fabric identity: an unused certificate from the pool,
   * registered on the channel through the chaincode's EnrollIdentity and saved to
   * gateway.json. Enrollments run one at a time through a promise queue, so two joins never
   * pick the same certificate; the queue swallows a failure so the next enrollment still runs,
   * while the caller sees it through `task`.
   */
  enrollIdentity(operator: Actor, actor: Actor): Promise<void> {
    const task = this.enrollmentQueue.then(async () => {
      if (this.config.identities[actor.id]) return;
      const contract = await this.connection.contract(operator);
      // A certificate gateway.json lists as spare may already be assigned on the ledger (after
      // gateway.json was restored from a backup, say). The chaincode then refuses it, and the next
      // spare certificate is tried. Any other refusal (operator authority, an unknown actor) is
      // the server's own fault, not the invitee's, so it is left as a server fault and logged.
      while (true) {
        const identity = this.unusedPoolIdentity(actor);
        try {
          await contract.submitTransaction(
            "EnrollIdentity",
            identity.mspId,
            fabricIdentityString(identity.certificate),
            actor.id,
          );
        } catch (error) {
          if (!/Certificate is already assigned/.test(failureText(error))) throw error;
          this.takenCertificates.add(identity.certificate);
          continue;
        }
        this.connection.saveIdentity(actor.id, identity);
        return;
      }
    });
    this.enrollmentQueue = task.catch(() => {});
    return task;
  }

  /**
   * A pool certificate nobody uses yet, from the organization the role belongs to. Each
   * certificate's MSP (membership service provider) is the organization that issued it:
   * manufacturers and distributors are Org2MSP, everyone else Org1MSP.
   */
  private unusedPoolIdentity(actor: Actor) {
    const used = new Set([
      ...Object.values(this.config.identities).map((identity) => identity.certificate),
      ...this.takenCertificates,
    ]);
    const mspId = ["manufacturer", "distributor"].includes(actor.role) ? "Org2MSP" : "Org1MSP";
    const identity = this.config.identityPool?.find(
      (candidate) => candidate.mspId === mspId && !used.has(candidate.certificate),
    );
    if (!identity)
      throw new HttpError(
        503,
        "ENROLLMENT_REQUIRED",
        "No unused local enrollment certificate remains. Configure a separately enrolled identity for this actor.",
      );
    return identity;
  }

  /** The operator's actor is created on the channel when the network is bootstrapped. */
  async recordActor(): Promise<void> {}

  height() {
    return this.connection.height();
  }

  /**
   * The live indicator and every open stream re-read status after each commit, and probing
   * peers can take seconds, so one read is shared for a few seconds.
   */
  status() {
    if (!this.cachedStatus || Date.now() - this.cachedStatus.at > STATUS_TTL_MS)
      this.cachedStatus = { at: Date.now(), value: this.readStatus() };
    return this.cachedStatus.value;
  }

  private async readStatus(): Promise<LedgerHealth> {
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

  /** FireFly is "up" only when every namespace it serves answers. */
  private async fireflyStatus(firefly: FireFlyClient) {
    const namespaces = firefly.namespaces();
    const answered = await Promise.all(
      namespaces.map((namespace) => firefly.namespaceUp(namespace)),
    );
    return { status: answered.every(Boolean) ? ("up" as const) : ("down" as const), namespaces };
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
    // The relay is not a staff user, so it has no users row to take a role from.
    const actorRole = row.actorId === "anonymous-relay" ? "relay" : (row.role ?? undefined);
    const orgName = row.orgId ? await this.organizationName(row.orgId) : undefined;
    return { actorRole, orgName, at: row.at * 1000 };
  };

  /** An organization's name, fetched once and then remembered. */
  private async organizationName(orgId: string): Promise<string | undefined> {
    if (!this.orgNames.has(orgId)) {
      const org = await this.get<Organization>(`org:${orgId}`).catch(() => null);
      if (org?.name) this.orgNames.set(orgId, org.name);
    }
    return this.orgNames.get(orgId);
  }

  /** Stops the event feed, lets a running enrollment finish, then closes connections. */
  async close() {
    await this.source.close();
    await this.enrollmentQueue;
    this.connection.close();
  }
}
