/**
 * The domain types the API works with, re-exported from @lotus/domain (an actor is exported
 * as `Actor`), plus a few shapes only the API needs.
 */
import type {
  ActorIdentity,
  CommandReceipt,
  DispenseReceipt,
  ExecuteOptions,
  LedgerDocument,
  Recall,
} from "@lotus/domain";

export type {
  ActorIdentity as Actor,
  ActorRole,
  DispenseReceipt,
  LedgerDocument,
  Lot,
  Organization,
  PendingLeaf,
  PublicFeed,
  Recall,
  Repository,
  Snapshot,
} from "@lotus/domain";

/** A command receipt with the records the API reads back from particular commands. */
export type CommandResult = CommandReceipt & {
  receipt?: DispenseReceipt;
  receipts?: DispenseReceipt[];
  document?: LedgerDocument;
  recall?: Recall;
};

/** Per-network engine settings; the ledger adds the transaction clock (`now`). */
export type DomainOptions = Omit<ExecuteOptions, "now">;

/** A staff or relay actor as the API stores it in the ledger. */
export type RegisteredActor = ActorIdentity & { name?: string; email?: string; active: boolean };
