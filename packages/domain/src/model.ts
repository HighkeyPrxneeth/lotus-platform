/**
 * Ledger entity shapes. Every entity is stored as JSON under a key `<prefix><id…>`; quantities are
 * decimal strings because they are unbounded base units and JSON has no bigint.
 */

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
export type StockHolderRole = "manufacturer" | "distributor" | "pharmacy";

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
  dispensedUnits: string;
  dispenseRecords: number;
  reportCount: number;
  severitySum: number;
  safetySignal: boolean;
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

/** One organization's position in one lot. `inbound` counts everything a pharmacy ever accepted. */
export type Stock = { lotId: string; orgId: string | null } & Record<StockBucket, string>;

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
  /** keccak256 of the single-use permit secret the patient presents at the counter. */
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
  commitment: string;
  leafIndex: number;
  segment: number;
  root: string;
  at: number;
}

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
  cutoffRecords: number;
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

/** Frontier of an append-only lot tree segment (see segments.ts). */
export interface TreeSegment {
  size: number;
  depth: number;
  side: string[];
  root?: string;
}

export interface RootRecord {
  at: number;
  size: number;
}

export interface Leaf {
  lotId: string;
  commitment: string;
  leafIndex: number;
  segment: number;
}

export interface DomainEvent {
  type: string;
  [field: string]: unknown;
}

export interface CommandReceipt {
  requestId: string;
  committedAt: number;
  events: DomainEvent[];
  [field: string]: unknown;
}

export interface CommandRecord {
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
  "used:",
  "nullifier:",
  "adjustment:",
] as const;

export type KeyPrefix = (typeof KEY_PREFIXES)[number];
