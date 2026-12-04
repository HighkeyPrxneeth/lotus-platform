/**
 * The local ledger's world state: one JSON document per key in SQLite's `entities` table.
 * It offers the synchronous calls the local ledger uses and the async Repository interface
 * the domain rules expect.
 */
import type { DatabaseSync } from "node:sqlite";
import type { Repository } from "../types.ts";

/**
 * The smallest string that sorts after every string starting with `prefix`, or null when
 * there is none. list() uses it as the top of a key range: key >= prefix AND key < bound.
 *
 * It counts in code points (whole characters), not in JavaScript's UTF-16 units, because
 * SQLite compares TEXT as UTF-8 bytes and UTF-8 byte order is code point order.
 * `[...prefix]` splits by code point, so a character JavaScript stores as two units (a
 * surrogate pair, such as an emoji) is one item, and is never cut in half.
 *
 * The bound is the prefix with its last character raised by one. Two edge cases:
 * - U+D800 to U+DFFF are reserved for surrogate halves and are not characters (UTF-8 cannot
 *   hold them), so after U+D7FF comes U+E000.
 * - U+10FFFF is the last character there is and cannot be raised, so it is dropped and the
 *   character before it is raised instead. If every character is U+10FFFF, or the prefix is
 *   empty, there is no bound.
 */
export function prefixUpperBound(prefix: string): string | null {
  const characters = [...prefix];
  while (characters.length > 0) {
    const lastCodePoint = characters.pop()!.codePointAt(0)!;
    if (lastCodePoint < 0x10ffff) {
      const nextCodePoint = lastCodePoint === 0xd7ff ? 0xe000 : lastCodePoint + 1;
      return characters.join("") + String.fromCodePoint(nextCodePoint);
    }
  }
  return null;
}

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
