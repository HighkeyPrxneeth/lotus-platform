/**
 * The public activity feed: which commands were committed, when, and by what kind of
 * organization. Each item is built from an allow-list of fields, and the most recent
 * items are kept in memory for the live indicator and its stream.
 */
import { ROLES } from "@lotus/domain";

/**
 * One committed transaction as the public sees it. The shape is an allow-list: payloads,
 * results, commitments, permit ids and report content never enter the activity feed.
 */
export interface ActivityItem {
  txId: string;
  block: number;
  command: string;
  actorRole: string;
  orgName?: string;
  at: number;
  status: "committed" | "rejected";
}

/**
 * Commands that touch a prescription or a patient. Naming the organization next to the
 * exact time of a dispense or permit would help link a person to a pharmacy visit, so
 * these items carry only the role.
 */
const PATIENT_COMMANDS = new Set([
  "issuePermit",
  "transferPermit",
  "dispense",
  "dispenseBatch",
  "report",
  "acknowledge",
]);
const KNOWN_ROLES = new Set<string>([...ROLES, "relay"]);
/** A command name: a letter, then up to 47 letters or digits. */
const COMMAND_NAME = /^[A-Za-z][A-Za-z0-9]{0,47}$/;
/** A transaction id: 1 to 128 letters, digits, colons, underscores or dashes. */
const TX_ID = /^[A-Za-z0-9:_-]{1,128}$/;

/**
 * Copies only allow-listed fields, validating each, so nothing else can leak through.
 * Returns null for an item that fails validation; an unknown role becomes "unknown".
 */
export function toActivityItem(input: {
  txId: string;
  block: number;
  command: string;
  actorRole?: string | null;
  orgName?: string | null;
  at: number;
  status?: "committed" | "rejected";
}): ActivityItem | null {
  if (!TX_ID.test(input.txId) || !COMMAND_NAME.test(input.command)) return null;
  if (!Number.isSafeInteger(input.block) || input.block < 0) return null;
  const actorRole =
    input.actorRole && KNOWN_ROLES.has(input.actorRole) ? input.actorRole : "unknown";
  const item: ActivityItem = {
    txId: input.txId,
    block: input.block,
    command: input.command,
    actorRole,
    at: Number.isFinite(input.at) ? Math.trunc(input.at) : Date.now(),
    status: input.status === "rejected" ? "rejected" : "committed",
  };
  if (input.orgName && !PATIENT_COMMANDS.has(input.command))
    item.orgName = String(input.orgName).slice(0, 180);
  return item;
}

type Listener = (item: ActivityItem) => void;

/** In-memory feed of recent activity with live subscribers. Capacity bounds memory. */
export class ActivityLog {
  private readonly items: ActivityItem[] = [];
  private readonly seen = new Set<string>();
  private readonly listeners = new Set<Listener>();
  private readonly capacity: number;

  constructor(capacity = 500) {
    this.capacity = capacity;
  }

  /**
   * Adds an item unless its txId was already recorded, and tells every subscriber. Returns
   * whether it was new. Past `capacity`, the oldest item is dropped.
   */
  record(item: ActivityItem): boolean {
    if (this.seen.has(item.txId)) {
      // FireFly can index a commit before this API journals who sent it; the next poll knows.
      const earlier = this.items.find(({ txId }) => txId === item.txId);
      if (earlier?.actorRole === "unknown") Object.assign(earlier, item);
      return false;
    }
    this.seen.add(item.txId);
    this.items.push(item);
    if (this.items.length > this.capacity) {
      const dropped = this.items.shift();
      if (dropped) this.seen.delete(dropped.txId);
    }
    for (const listener of this.listeners) listener(item);
    return true;
  }

  /** Newest first. */
  recent(limit: number): ActivityItem[] {
    return this.items.slice(-limit).reverse();
  }

  /** Oldest first: what a reconnecting stream missed after `block`. */
  after(block: number): ActivityItem[] {
    return this.items.filter((item) => item.block > block);
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
