import type { DatabaseSync } from "node:sqlite";
import type { Repository } from "../types.ts";

/**
 * Smallest string greater than every string starting with `prefix`, or null when none
 * exists. SQLite compares TEXT bytewise in UTF-8, which matches code point order.
 */
export function prefixUpperBound(prefix: string): string | null {
  const points = [...prefix];
  while (points.length) {
    const last = points.pop()!.codePointAt(0)!;
    if (last < 0x10ffff) {
      const next = last === 0xd7ff ? 0xe000 : last + 1;
      return points.join("") + String.fromCodePoint(next);
    }
  }
  return null;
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

  async list<T>(prefix: string): Promise<Record<string, T>> {
    const upper = prefixUpperBound(prefix);
    const rows = (
      upper === null
        ? this.db.prepare("SELECT key,value FROM entities WHERE key >= ? ORDER BY key").all(prefix)
        : this.db
            .prepare("SELECT key,value FROM entities WHERE key >= ? AND key < ? ORDER BY key")
            .all(prefix, upper)
    ) as { key: string; value: string }[];
    return Object.fromEntries(rows.map((row) => [row.key, JSON.parse(row.value) as T]));
  }
}
