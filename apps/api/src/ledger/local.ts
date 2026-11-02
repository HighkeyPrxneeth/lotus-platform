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
import { appendJournal, type JournalRow } from "../storage/database.ts";
import { SqliteRepository } from "./repository.ts";
import type { FireFlyHealth, Ledger } from "./types.ts";

export const RELAY_ACTOR = {
  id: "anonymous-relay",
  role: "relay",
  orgId: null,
  name: "Anonymous relay",
  active: true,
} as const;

const PUBLIC_SUMMARY_ACTOR: Actor = { id: "public-summary", role: "auditor", orgId: null };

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
    // Proof verification may await worker threads, so the engine runs against staged
    // writes and SQLite is entered only to commit them.
    const writes = new Map<string, unknown>();
    const staged = {
      get: (key: string) => this.repository.read(key),
      put: (key: string, value: unknown) => void writes.set(key, value),
      delete: (key: string) => void writes.set(key, undefined),
    };
    const result = (await execute(staged, actor, command, payload, requestId, {
      ...this.options,
      now: Math.floor(Date.now() / 1000),
    })) as CommandResult;
    let seq: number | null;
    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (const [key, value] of writes)
        value === undefined ? this.repository.remove(key) : this.repository.write(key, value);
      seq = appendJournal(this.db, {
        requestId,
        actorId: actor.id,
        command,
        result,
        at: result.committedAt,
      });
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    if (seq !== null)
      this.recordActivity(
        { seq, requestId, actorId: actor.id, command, at: result.committedAt },
        actor,
      );
    return result;
  }

  private recordActivity(row: JournalRow, actor: Actor | null) {
    const orgName = actor?.orgId
      ? this.repository.read<Organization>(`org:${actor.orgId}`)?.name
      : undefined;
    const item = toActivityItem({
      txId: sha256(`${this.options.network}:${row.requestId}`),
      block: row.seq,
      command: row.command,
      actorRole: actor?.role,
      orgName,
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

  async close(): Promise<void> {
    await this.pending;
  }
}
