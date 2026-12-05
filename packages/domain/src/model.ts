// Ledger entity shapes, roles and key prefixes. Every entity is stored as JSON under a key
// `<prefix><id…>`. Quantities are decimal strings because they can exceed what a JavaScript
// number holds exactly, and JSON has no bigint.

export const ROLES = [
  "manufacturer",
  "distributor",
  "pharmacy",
  "prescriber",
  "regulator",
  "operator",
  "auditor",
] as const;

export type Role = (typeof ROLES)[number];
/** The anonymous relay is a system actor: it submits proofs on behalf of patients. */
export type ActorRole = Role | "relay";

export const isRole = (value: unknown): value is Role =>
  (ROLES as readonly unknown[]).includes(value);

/** The authenticated caller of a command, as the API session or Fabric identity resolves it. */
export interface ActorIdentity {
  id: string;
  orgId: string | null;
  role: ActorRole;
}

export interface Actor extends ActorIdentity {
  name: string;
  active: boolean;
}

export interface Organization {
  id: string;
  name: string;
  type: Exclude<Role, "operator">;
  /** Numeric region code; regulators see recall reach counted per region. */
  region: number;
  facility: string;
  active: boolean;
}

export interface LedgerDocument {
  id: string;
  name: string;
  digest: string;
  ownerOrgId: string | null;
  public: boolean;
  mime: string;
  storage?: "ipfs";
  cid?: string;
  ciphertextDigest?: string;
}

export interface Lot {
  id: string;
  name: string;
  code: string;
  namespace: string;
  lotNumber: string;
  expiry: number;
  quantity: string;
  manufacturerId: string | null;
  documentId: string | null;
  registeredAt: number;
  /** Anonymous adverse-event reports accepted for this lot, and the sum of their severities. */
  reportCount: number;
  severitySum: number;
  /** Raised once `reportCount` reaches the network's signal threshold. */
  safetySignal: boolean;
  /** The tree segment new fills are sealed into (see segments.ts). */
  currentSegment: number;
  recallId?: string;
}

export const STOCK_BUCKETS = [
  "available",
  "quarantine",
  "inTransit",
  "inbound",
  "dispensed",
  "returned",
  "shrinkage",
] as const;

export type StockBucket = (typeof STOCK_BUCKETS)[number];

/**
 * One organization's position in one lot. `inbound` counts everything a pharmacy ever accepted,
 * and `fills` counts its dispense records.
 */
export type Stock = { lotId: string; orgId: string | null; fills: number } & Record<
  StockBucket,
  string
>;

export interface Shipment {
  id: string;
  lotId: string;
  fromOrgId: string | null;
  toOrgId: string;
  quantity: string;
  status: "pending" | "accepted" | "rejected";
  kind: "shipment" | "return";
  sourceBucket: "available" | "quarantine";
  documentId: string | null;
  createdAt: number;
  reason: string;
  resolvedAt?: number;
  resolution?: string;
}

export interface StockAdjustment {
  id: string;
  lotId: string;
  orgId: string | null;
  quantity: string;
  bucket: "available" | "quarantine";
  reason: string;
  at: number;
}

export interface Permit {
  id: string;
  code: string;
  namespace: string;
  balance: string;
  quantity: string;
  expiry: number;
  prescriberId: string | null;
  /**
   * keccak256 (the Ethereum hash function) of the single-use permit secret the patient presents
   * at the counter. Not to be confused with a fill's `commitment`, which is a Poseidon hash the
   * patient can later prove things about: this one is only ever checked by plain code.
   */
  holderCommit: string;
  boundOrgId: string | null;
  createdAt: number;
}

export interface DispenseReceipt {
  id: string;
  lotId: string;
  orgId: string | null;
  pharmacy: string;
  region: number;
  quantity: string;
  /** The patient's one-time Poseidon commitment for this fill, as a decimal string. */
  commitment: string;
  at: number;
}

/**
 * What a patient did about a recall: 1 stopped taking it, 2 returned it, 3 consulted a
 * professional.
 */
export type SignalAction = 1 | 2 | 3;

export interface Recall {
  id: string;
  lotId: string;
  classification: number;
  reason: string;
  instructions: string;
  fromSignal: boolean;
  documentId: string | null;
  regulatorId: string | null;
  issuedAt: number;
  /** Anonymous acknowledgements received, in total and by action. */
  acks: number;
  actions: Record<SignalAction, number>;
}

export interface AdverseEventReport {
  id: string;
  lotId: string;
  severity: number;
  documentId: string;
  digest: string;
  at: number;
}

/**
 * One segment of a lot's Merkle tree, stored as its frontier only (see segments.ts). A Merkle
 * tree hashes leaves in pairs, level by level, down to one root; the frontier is the handful of
 * nodes needed to add the next leaf, so the ledger never stores the whole tree.
 */
export interface TreeSegment {
  /** Number of leaves. */
  size: number;
  /** Number of levels above the leaves. */
  depth: number;
  /**
   * The frontier: `side[level]` is the newest left node at that level, and `side[depth]` the root.
   */
  side: string[];
  root?: string;
}

/**
 * Stored under `root:` for every root a seal produces: when it was made and how many leaves it
 * covers.
 */
export interface RootRecord {
  at: number;
  size: number;
}

/** A fill's commitment that is public but not yet in the lot's tree. */
export interface PendingLeaf {
  lotId: string;
  commitment: string;
}

/** A sealed fill: its commitment and its position in the lot's tree. */
export interface Leaf {
  lotId: string;
  commitment: string;
  leafIndex: number;
  segment: number;
}

/**
 * Something a command did, reported in its receipt (and, on Fabric, in the LotusCommitted event).
 */
export interface DomainEvent {
  type: string;
  [field: string]: unknown;
}

/** What `execute` returns: the handler's result plus the request id, time and events. */
export interface CommandReceipt {
  requestId: string;
  committedAt: number;
  events: DomainEvent[];
  [field: string]: unknown;
}

/** Stored under `command:<requestId>` so a repeated request gets the same receipt back. */
export interface CommandRecord {
  /** Fingerprint of actor, command and payload; a reused id with a different one is refused. */
  digest: string;
  actorId: string;
  result: CommandReceipt;
}

/** Key prefixes in use. `list(prefix)` on a Repository returns every entity under one of them. */
export const KEY_PREFIXES = [
  "org:",
  "actor:",
  "lot:",
  "stock:",
  "shipment:",
  "permit:",
  "recall:",
  "receipt:",
  "report:",
  "document:",
  "command:",
  "tree:",
  "root:",
  "leaf:",
  "pending:",
  "used:",
  "nullifier:",
  "adjustment:",
] as const;

export type KeyPrefix = (typeof KEY_PREFIXES)[number];
