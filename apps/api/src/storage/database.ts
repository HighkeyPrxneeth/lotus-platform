/**
 * The API's SQLite database: creating its tables when it opens, and appending to the journal
 * of committed commands.
 */
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

/**
 * Opens the API's SQLite database. `entities` and `journal` form the local ledger;
 * the other tables hold off-ledger application state (staff accounts, sessions,
 * invitations, encrypted documents, drafts and recall imports) in both ledger modes.
 */
export function openDatabase(path: string): DatabaseSync {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  // WAL lets reads continue while a write is in progress; busy_timeout waits up to 5 s for
  // a lock instead of failing at once.
  db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;");
  db.exec(`
    CREATE TABLE IF NOT EXISTS entities(key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
      role TEXT NOT NULL, orgId TEXT, password TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, userId TEXT NOT NULL, csrf TEXT NOT NULL,
      expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS invitations(hash TEXT PRIMARY KEY, email TEXT NOT NULL, name TEXT NOT NULL,
      role TEXT NOT NULL, orgId TEXT, expires INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS documents(id TEXT PRIMARY KEY, ownerOrgId TEXT, name TEXT NOT NULL,
      mime TEXT NOT NULL, digest TEXT NOT NULL, bytes BLOB NOT NULL, anonymous INTEGER NOT NULL DEFAULT 0,
      createdAt INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS journal(seq INTEGER PRIMARY KEY AUTOINCREMENT, requestId TEXT UNIQUE NOT NULL,
      actorId TEXT NOT NULL, command TEXT NOT NULL, result TEXT NOT NULL, at INTEGER NOT NULL, txId TEXT);
    CREATE TABLE IF NOT EXISTS drafts(id TEXT PRIMARY KEY, userId TEXT NOT NULL, value TEXT NOT NULL,
      updatedAt INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS imports(id TEXT PRIMARY KEY, value TEXT NOT NULL, at INTEGER NOT NULL);`);
  // CREATE TABLE IF NOT EXISTS leaves an existing journal as it is, so a journal table
  // without the txId column gets it added here.
  const columns = db.prepare("PRAGMA table_info(journal)").all() as { name: string }[];
  if (!columns.some(({ name }) => name === "txId"))
    db.exec("ALTER TABLE journal ADD COLUMN txId TEXT");
  return db;
}

/** A journal row as the activity feed reads it back. */
export interface JournalRow {
  seq: number;
  requestId: string;
  actorId: string;
  command: string;
  at: number;
}

/** What is recorded for one committed command. `at` is in seconds. */
export interface JournalEntry {
  requestId: string;
  actorId: string;
  command: string;
  result: unknown;
  at: number;
}

/**
 * Records a committed command. Returns the new sequence number, or null for a replay: a
 * request id that is already journaled is ignored (INSERT OR IGNORE on the unique column).
 */
export function appendJournal(db: DatabaseSync, entry: JournalEntry): number | null {
  const outcome = db
    .prepare("INSERT OR IGNORE INTO journal(requestId,actorId,command,result,at) VALUES(?,?,?,?,?)")
    .run(entry.requestId, entry.actorId, entry.command, JSON.stringify(entry.result), entry.at);
  return outcome.changes ? Number(outcome.lastInsertRowid) : null;
}
