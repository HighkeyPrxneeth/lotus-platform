/**
 * How the engine talks to storage. `Repository` is what each ledger backend implements, and
 * `WorkingState` is the per-command layer on top that makes a command all-or-nothing.
 */
import type { DomainEvent } from "./model.ts";

/** Storage contract every ledger backend implements (local SQLite, Fabric world state, tests). */
export interface Repository {
  get<T>(key: string): Promise<T | null>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
  /** All entities whose key starts with `prefix` (for example "lot:"), keyed by full key. */
  list<T>(prefix: string): Promise<Record<string, T>>;
}

/**
 * The part of a Repository that command execution uses. Synchronous reads and writes are
 * accepted as well, so a backend can stage writes in memory and commit them itself.
 */
export interface CommandStore {
  get(key: string): unknown;
  put(key: string, value: unknown): unknown;
  delete(key: string): unknown;
}

/**
 * Transaction-local view of the ledger. Reads see this transaction's own earlier writes (Fabric
 * proposals don't), and nothing reaches the store until `flush`, so a command that throws
 * leaves no partial writes behind.
 */
export class WorkingState {
  readonly repo: CommandStore;
  /** Every value read or written so far, so each key is fetched from the store at most once. */
  readonly cache = new Map<string, unknown>();
  /** Staged writes in the order they were first made; `undefined` marks a delete. */
  readonly writes = new Map<string, unknown>();
  /** Events the command raised, returned in its receipt. */
  readonly events: DomainEvent[] = [];

  constructor(repo: CommandStore) {
    this.repo = repo;
  }

  // Values are copied on the way in and out, so a handler that edits an entity it read changes
  // nothing until it calls `put` with it.
  async get<T>(key: string): Promise<T | null> {
    if (!this.cache.has(key)) this.cache.set(key, await this.repo.get(key));
    return structuredClone(this.cache.get(key)) as T | null;
  }

  put(key: string, value: unknown): void {
    this.cache.set(key, structuredClone(value));
    this.writes.set(key, structuredClone(value));
  }

  /** Staged like a write: a deleted key reads as absent until `flush` removes it. */
  delete(key: string): void {
    this.cache.set(key, null);
    this.writes.set(key, undefined);
  }

  event(type: string, data: Record<string, unknown>): void {
    this.events.push({ type, ...data });
  }

  /** Sends every staged write and delete to the store, one at a time, in staging order. */
  async flush(): Promise<void> {
    for (const [key, value] of this.writes)
      await (value === undefined ? this.repo.delete(key) : this.repo.put(key, value));
  }
}
