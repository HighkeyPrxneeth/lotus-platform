// The local ledger's world state: one JSON document per key in SQLite's `entities` table.
// It offers the synchronous calls the local ledger uses and the async Repository interface
// the domain rules expect.
import type { DatabaseSync } from "node:sqlite";
import { prefixUpperBound } from "@lotus/domain";
import type { Repository } from "../types.ts";

interface EntityRow {
  key: string;
  value: string;
}

/** World state of the local ledger: one JSON document per key in the `entities` table. */
export class SqliteRepository implements Repository {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  read<T>(key: string): T | null {
    const row = this.db.prepare("SELECT value FROM entities WHERE key=?").get(key) as
      { value: string } | undefined;
    return row ? (JSON.parse(row.value) as T) : null;
  }

  write(key: string, value: unknown): void {
    this.db
      .prepare(
        "INSERT INTO entities(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      )
      .run(key, JSON.stringify(value));
  }

  async get<T>(key: string): Promise<T | null> {
    return this.read<T>(key);
  }

  async put(key: string, value: unknown): Promise<void> {
    this.write(key, value);
  }

  remove(key: string): void {
    this.db.prepare("DELETE FROM entities WHERE key=?").run(key);
  }

  async delete(key: string): Promise<void> {
    this.remove(key);
  }

  /** Every entity whose key starts with `prefix`, read as one key range so the index is used. */
  async list<T>(prefix: string): Promise<Record<string, T>> {
    const upper = prefixUpperBound(prefix);
    let rows: EntityRow[];
    if (upper === null)
      rows = this.db
        .prepare("SELECT key,value FROM entities WHERE key >= ? ORDER BY key")
        .all(prefix) as unknown as EntityRow[];
    else
      rows = this.db
        .prepare("SELECT key,value FROM entities WHERE key >= ? AND key < ? ORDER BY key")
        .all(prefix, upper) as unknown as EntityRow[];
    return Object.fromEntries(rows.map((row) => [row.key, JSON.parse(row.value) as T]));
  }
}
