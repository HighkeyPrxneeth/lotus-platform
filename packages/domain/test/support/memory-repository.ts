/** An in-memory store for tests, so the domain runs without a ledger. */
import type { Repository } from "../../src/index.ts";

/** In-memory Repository that also records which prefixes were listed. */
export class MemoryRepository implements Repository {
  readonly entries = new Map<string, unknown>();
  readonly listed: string[] = [];
  writes = 0;

  async get<T>(key: string): Promise<T | null> {
    return this.entries.has(key) ? (structuredClone(this.entries.get(key)) as T) : null;
  }

  async put(key: string, value: unknown): Promise<void> {
    this.writes++;
    this.entries.set(key, structuredClone(value));
  }

  async delete(key: string): Promise<void> {
    this.writes++;
    this.entries.delete(key);
  }

  async list<T>(prefix: string): Promise<Record<string, T>> {
    this.listed.push(prefix);
    return Object.fromEntries(
      [...this.entries]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, value]) => [key, structuredClone(value) as T]),
    );
  }

  /** Every entity keyed by full key, in key order. */
  plainEntities(): Record<string, unknown> {
    return Object.fromEntries(
      [...this.entries]
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([key, value]) => [key, structuredClone(value)]),
    );
  }

  /** The same, with each value carrying its key in `_key`, as the ledger backends load them. */
  keyedEntities(): Record<string, unknown> {
    return Object.fromEntries(
      Object.entries(this.plainEntities()).map(([key, value]) => [
        key,
        { ...(value as object), _key: key },
      ]),
    );
  }

  /** A comparable dump of the whole state. */
  dump(): string {
    return JSON.stringify(this.plainEntities());
  }
}
