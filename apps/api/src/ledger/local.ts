/**
 * The local ledger: runs the domain rules (packages/domain) directly against this API's
 * SQLite database. The dev, local and sandbox profiles and the tests all use it.
 */
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { ANONYMITY_FLOOR, execute, publicFeed, snapshot } from "@lotus/domain";
import { loadVerificationKey } from "@lotus/zk/artifacts";
import type {
  Actor,
  CommandResult,
  DomainOptions,
  Organization,
  PendingLeaf,
  RegisteredActor,
} from "../types.ts";
import { sha256 } from "../http/validation.ts";
import { ActivityLog, toActivityItem } from "../services/activity.ts";
import { appendJournal, type JournalEntry, type JournalRow } from "../storage/database.ts";
import { SqliteRepository } from "./repository.ts";
import type { FireFlyHealth, Ledger } from "./types.ts";

/**
 * The relay: the API's own actor that submits patients' anonymous proofs and seals pending
 * fills. The ledger records the relay as the sender, never a browser or a staff account.
 */
export const RELAY_ACTOR = {
  id: "anonymous-relay",
  role: "relay",
  orgId: null,
  name: "Anonymous relay",
  active: true,
} as const;

/** The read-only auditor scope /api/public/verify reads custody through. */
const PUBLIC_SUMMARY_ACTOR: Actor = { id: "public-summary", role: "auditor", orgId: null };

/**
 * The local network name. It is part of every recall topic a proof commits to and of every
 * signed receipt, so it must stay exactly as it is.
 */
export const localNetwork = (sandbox: boolean) => (sandbox ? "lotus-sandbox-v2" : "lotus-local-v2");

/**
 * The local ledger: the domain engine over SQLite. Commands run one at a time; each
 * commits its writes and its journal row in one SQLite transaction. The journal
 * sequence number is the block number reported in activity and status.
 */
export class LocalLedger implements Ledger {
  readonly mode = "local" as const;
  readonly transport = "sqlite" as const;
  readonly options: DomainOptions;
  readonly activity = new ActivityLog();
  readonly repository: SqliteRepository;
  private readonly db: DatabaseSync;
  /** The end of the command queue: the next command starts when this settles. */
  private pending: Promise<unknown> = Promise.resolve();

  constructor(db: DatabaseSync, { sandbox = false, anonymityFloor = ANONYMITY_FLOOR } = {}) {
    this.db = db;
    this.repository = new SqliteRepository(db);
    this.options = {
      network: localNetwork(sandbox),
      signalThreshold: 3,
      anonymityFloor,
      verificationKey: loadVerificationKey(),
    };
    if (!this.repository.read(`actor:${RELAY_ACTOR.id}`))
      this.repository.write(`actor:${RELAY_ACTOR.id}`, RELAY_ACTOR);
    this.replayJournal();
  }

  /**
   * Queues the command behind every earlier one, so commands run strictly one at a time.
   * The caller gets this command's own result or error. The queue itself swallows the
   * error (`.catch(() => {})`) so one failed command does not stop the ones after it.
   */
  run(
    actor: Actor,
    command: string,
    payload: Record<string, unknown>,
    requestId: string = randomUUID(),
  ) {
    const job = this.pending.then(() => this.commit(actor, command, payload, requestId));
    this.pending = job.catch(() => {});
    return job;
  }

  private async commit(
    actor: Actor,
    command: string,
    payload: Record<string, unknown>,
    requestId: string,
  ) {
    const writes = new Map<string, unknown>();
    const result = await this.executeStaged(writes, actor, command, payload, requestId);
    const seq = this.saveWrites(writes, {
      requestId,
      actorId: actor.id,
      command,
      result,
      at: result.committedAt,
    });
    // A repeated request id (seq null) was journaled the first time, so it is not new activity.
    if (seq !== null)
      this.recordActivity(
        { seq, requestId, actorId: actor.id, command, at: result.committedAt },
        actor,
      );
    return result;
  }

  /**
   * Runs the domain rules with their writes collected in `writes` instead of the database
   * (a key mapped to undefined is a delete). Proof verification may wait on worker threads,
   * so no SQLite transaction is held open while the rules run.
   */
  private async executeStaged(
    writes: Map<string, unknown>,
    actor: Actor,
    command: string,
    payload: Record<string, unknown>,
    requestId: string,
  ): Promise<CommandResult> {
    const staged = {
      get: (key: string) => this.repository.read(key),
      put: (key: string, value: unknown) => {
        writes.set(key, value);
      },
      delete: (key: string) => {
        writes.set(key, undefined);
      },
    };
    return (await execute(staged, actor, command, payload, requestId, {
      ...this.options,
      now: Math.floor(Date.now() / 1000),
    })) as CommandResult;
  }

  /**
   * Applies the staged writes and the journal row in one SQLite transaction, so either both
   * land or neither does. Returns the journal sequence number, or null when the request id
   * was already journaled.
   */
  private saveWrites(writes: Map<string, unknown>, entry: JournalEntry): number | null {
    // IMMEDIATE takes the write lock now, so no other connection can write in between.
    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (const [key, value] of writes) {
        if (value === undefined) this.repository.remove(key);
        else this.repository.write(key, value);
      }
      const seq = appendJournal(this.db, entry);
      this.db.exec("COMMIT");
      return seq;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  private recordActivity(row: JournalRow, actor: Actor | null) {
    const orgName = actor?.orgId
      ? this.repository.read<Organization>(`org:${actor.orgId}`)?.name
      : undefined;
    const item = toActivityItem({
      // A hash, so the request id (the client's retry key) is never published.
      txId: sha256(`${this.options.network}:${row.requestId}`),
      block: row.seq,
      command: row.command,
      actorRole: actor?.role,
      orgName,
      // The journal keeps seconds; activity items use milliseconds.
      at: row.at * 1000,
    });
    if (item) this.activity.record(item);
  }

  /** Restores the recent activity feed from the durable journal after a restart. */
  private replayJournal() {
    const rows = this.db
      .prepare("SELECT seq,requestId,actorId,command,at FROM journal ORDER BY seq DESC LIMIT 500")
      .all() as unknown as JournalRow[];
    for (const row of rows.reverse())
      this.recordActivity(row, this.repository.read<Actor>(`actor:${row.actorId}`));
  }

  snapshot(actor: Actor) {
    return snapshot(this.repository, actor);
  }

  async pendingFills() {
    return Object.values(await this.repository.list<PendingLeaf>("pending:"));
  }

  publicFeed() {
    const { network, anonymityFloor } = this.options;
    return publicFeed(this.repository, { network, anonymityFloor, checkedAt: Date.now() });
  }

  async get<T>(key: string): Promise<T | null> {
    return this.repository.read<T>(key);
  }

  publicReader(): Actor {
    return PUBLIC_SUMMARY_ACTOR;
  }

  async prepareOperatorSetup(): Promise<string> {
    return randomUUID();
  }

  /** Nothing to do: local actors need no certificate. */
  async enrollIdentity(): Promise<void> {}

  async recordActor(actor: RegisteredActor): Promise<void> {
    this.repository.write(`actor:${actor.id}`, actor);
  }

  async height(): Promise<number> {
    const row = this.db.prepare("SELECT MAX(seq) AS height FROM journal").get() as {
      height: number | null;
    };
    return row.height ?? 0;
  }

  async status() {
    return {
      mode: this.mode,
      network: this.options.network,
      height: await this.height(),
      peers: [],
    };
  }

  async fireflyHealth(): Promise<FireFlyHealth> {
    return { configured: false, connected: false };
  }

  /** Waits for every queued command to finish. */
  async close(): Promise<void> {
    await this.pending;
  }
}
