// The shared services every router receives, created once in createApp, and a small role
// check that routes use.
import type { DatabaseSync } from "node:sqlite";
import { DomainError } from "@lotus/domain";
import type { Config } from "./config.ts";
import type { StaffUser } from "./http/auth.ts";
import type { Ledger, LedgerStatus } from "./ledger/types.ts";
import type { LedgerStream } from "./services/stream.ts";
import type { IpfsStore } from "./storage/ipfs.ts";
import type { KeyMaterial, ReceiptSigner } from "./storage/keys.ts";
import type { Vault } from "./storage/vault.ts";

/** Everything a router needs, created once per app in createApp(). */
export interface AppContext {
  config: Config;
  db: DatabaseSync;
  ledger: Ledger;
  /**
   * The IPFS node encrypted documents are also pinned to, and read back from, when configured.
   * The sealed bytes are always kept in SQLite as well. Null means SQLite only.
   */
  ipfs: IpfsStore | null;
  vault: Vault;
  keys: KeyMaterial;
  signReceipt: ReceiptSigner;
  stream: LedgerStream;
  readStatus: () => Promise<LedgerStatus>;
}

/** Throws FORBIDDEN unless the signed-in user holds one of `roles`. */
export function requireRole(user: StaffUser | null, roles: string[], message: string): StaffUser {
  if (!user || !roles.includes(user.role)) throw new DomainError("FORBIDDEN", message, 403);
  return user;
}
