// Shapes of the LOTUS HTTP API (the routes in apps/api/src/routes and the domain projections in
// packages/domain). Quantities are decimal strings because the ledger stores them as bigints;
// times from the ledger are Unix seconds, times from the API process are milliseconds.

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
export type OrganizationType = Exclude<Role, "operator">;
export type LedgerMode = "local" | "fabric";
export type CodeNamespace = "NDC" | "GTIN" | "LOCAL";

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  orgId: string | null;
}

export interface Session {
  user: User | null;
  csrf: string | null;
  setupRequired: boolean;
  ledger: LedgerMode;
  transport: string;
  network: string;
  sandbox: boolean;
}

export interface AuthResult {
  user: User;
  csrf: string;
}

export interface Invitation {
  name: string;
  email: string;
  role: Role;
}

export interface PendingInvitation {
  email: string;
  name: string;
  role: Role;
  orgId: string | null;
  /** Milliseconds. */
  expires: number;
}

export interface CreatedInvitation {
  url: string;
  expiresAt: number;
}

export interface Organization {
  id: string;
  name: string;
  type: OrganizationType;
  region: number;
  facility: string;
  active: boolean;
}

export interface Actor {
  id: string;
  orgId: string | null;
  role: Role;
  name: string;
  active: boolean;
}

export interface Lot {
  id: string;
  name: string;
  code: string;
  namespace: CodeNamespace;
  lotNumber: string;
  /** Unix seconds. */
  expiry: number;
  quantity: string;
  manufacturerId: string;
  manufacturer: string;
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

/** Unit buckets per lot and organization. Every bucket is a decimal string. */
export interface Stock {
  lotId: string;
  orgId: string;
  available: string;
  quarantine: string;
  inTransit: string;
  inbound: string;
  dispensed: string;
  returned: string;
  shrinkage: string;
}

export type ShipmentStatus = "pending" | "accepted" | "rejected";

export interface Shipment {
  id: string;
  lotId: string;
  fromOrgId: string;
  toOrgId: string;
  quantity: string;
  status: ShipmentStatus;
  kind: "shipment" | "return";
  sourceBucket: "available" | "quarantine";
  documentId: string | null;
  createdAt: number;
  reason: string;
  /** Set when the recipient accepts or rejects. */
  resolvedAt?: number;
  resolution?: string;
}

export interface Permit {
  id: string;
  code: string;
  namespace: CodeNamespace;
  balance: string;
  quantity: string;
  expiry: number;
  prescriberId: string;
  /**
   * keccak256 hash of the permit secret: the patient proves they hold the permit by showing the
   * secret.
   */
  holderCommit: string;
  /**
   * The pharmacy that may fill the permit (set by its first fill or a transfer), or null before.
   */
  boundOrgId: string | null;
  createdAt: number;
}

export interface Receipt {
  id: string;
  lotId: string;
  orgId: string;
  pharmacy: string;
  region: number;
  quantity: string;
  /** The one-time number recorded for this fill in place of the patient's identity. */
  commitment: string;
  at: number;
}

/** A receipt signed by the API's receipt key (returned by commands and /api/receipts/:id). */
export interface SignedReceipt extends Receipt {
  v: 2;
  type: "receipt";
  network: string;
  signature: string;
}

export type RecallClass = 1 | 2 | 3;

export interface Recall {
  id: string;
  lotId: string;
  classification: RecallClass;
  reason: string;
  instructions: string;
  fromSignal: boolean;
  documentId: string | null;
  regulatorId: string;
  issuedAt: number;
  /**
   * How many dispense records the lot had when the recall was issued (they are the ones affected).
   */
  cutoffRecords: number;
  acks: number;
  /** Acknowledgement counts keyed by action 1 | 2 | 3. */
  actions: Record<"1" | "2" | "3", number>;
}

export interface Report {
  id: string;
  lotId: string;
  severity: number;
  documentId: string;
  digest: string;
  at: number;
}

export interface StockAdjustment {
  id: string;
  lotId: string;
  orgId: string | null;
  quantity: string;
  bucket: "available" | "quarantine";
  reason: string;
  /** Unix seconds. */
  at: number;
}

export interface RegionalRelease {
  recallId: string;
  cells: { region: number; records: number | null; suppressed: boolean }[];
}

export interface Workspace {
  organizations: Organization[];
  lots: Lot[];
  stocks: Stock[];
  shipments: Shipment[];
  permits: Permit[];
  receipts: Receipt[];
  recalls: Recall[];
  reports: Report[];
  regions: RegionalRelease[];
  actors: Actor[];
  adjustments: StockAdjustment[];
  documents: DocumentRecord[];
  user: User;
  ledger: LedgerMode;
  transport: string;
  network: string;
  /** When the server answered, in milliseconds since 1970 (ledger record times are in seconds). */
  checkedAt: number;
  sandbox: boolean;
}

export interface CommandResponse<Result = Record<string, unknown>> {
  status: "committed";
  ledger: LedgerMode;
  result: Result & { requestId: string; committedAt: number; events: { name: string }[] };
}

export interface DocumentRecord {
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

export interface AuditRow {
  seq: number;
  requestId: string;
  /** The Fabric transaction, once seen. The local ledger has none. */
  txId: string | null;
  actorId: string;
  command: string;
  at: number;
}

export interface AuditResponse {
  rows: AuditRow[];
  ledger: LedgerMode;
  note: string;
}

export interface IntegrationsResponse {
  /** When the server answered, in milliseconds since 1970 (ledger record times are in seconds). */
  checkedAt: number;
  ledger: LedgerMode;
  transport: string;
  network: string;
  firefly: { configured: boolean; connected: boolean; error?: string };
  documentStorage: {
    type: "ipfs" | "encrypted-sqlite";
    connected: boolean;
    version?: string;
    error?: string;
  };
  caliper: unknown;
  verification: unknown;
}

export interface PublicLot {
  id: string;
  name: string;
  code: string;
  namespace: CodeNamespace;
  lotNumber: string;
  expiry: number;
  documentId?: string | null;
  registeredAt: number;
  recallId?: string;
  manufacturer: string;
}

export interface PublicRecall {
  id: string;
  lotId: string;
  classification: RecallClass;
  reason: string;
  instructions: string;
  documentId?: string | null;
  issuedAt: number;
}

/**
 * A fill's commitment as a leaf of its lot's Merkle tree (a tree of hashes whose single top hash,
 * the root, stands for every leaf). Patients recompute the tree to prove a fill is theirs.
 */
interface PublicLeaf {
  lotId: string;
  commitment: string;
  leafIndex: number;
  segment: number;
}

/** A fill that is public but not yet in its lot's tree. */
export interface PendingLeaf {
  lotId: string;
  commitment: string;
}

export interface PublicFeed {
  lots: PublicLot[];
  recalls: PublicRecall[];
  leaves: PublicLeaf[];
  pending: PendingLeaf[];
  roots: { key: string }[];
  network: string;
  /** When the server answered, in milliseconds since 1970 (ledger record times are in seconds). */
  checkedAt: number;
  /** The fewest fills a lot's tree must hold before a proof against it is accepted. */
  anonymityFloor: number;
  receiptKey: JsonWebKey;
}

export interface PublicCustody {
  lotId: string;
  status: ShipmentStatus;
  fromRole?: OrganizationType;
  toRole?: OrganizationType;
  /** Unix seconds rounded down to the day. */
  day: number;
}

export interface VerifyResult {
  matches: PublicLot[];
  custody: PublicCustody[];
  recalls: PublicRecall[];
  /** When the server answered, in milliseconds since 1970 (ledger record times are in seconds). */
  checkedAt: number;
}

export interface FdaEvent {
  recall_number?: string;
  classification?: string;
  product_description?: string;
  reason_for_recall?: string;
  product_ndc?: string[];
  code_info?: string;
  openfda?: { product_ndc?: string[] };
  [field: string]: unknown;
}

export interface ImportItem {
  source: FdaEvent;
  sourceDigest: string;
  lotIds: string[];
  status: "exact-candidates" | "unresolved";
}

export interface ImportBatch {
  id: string;
  items: ImportItem[];
}

export interface FetchedImport {
  source: string;
  fetchedAt: number;
  events: FdaEvent[];
}

export interface ReplayResult {
  recalled: Recall[];
  matchedLots: number;
  exactRecords: number;
  productRecords: number;
}

export interface AnonymousUpload {
  id: string;
  digest: string;
}

/* Ledger observability (GET /api/ledger/status, /activity, /stream). */

interface LedgerPeer {
  name: string;
  org: string;
  status: "up" | "down";
}

export interface LedgerStatus {
  mode: LedgerMode;
  network: string;
  channel?: string;
  chaincode?: string;
  /** Null when the API does not report block height. */
  height: number | null;
  peers: LedgerPeer[];
  firefly?: { status: string; namespaces: string[] };
  ipfs?: { status: string; peerId?: string };
  /** When the server answered, in milliseconds since 1970 (ledger record times are in seconds). */
  checkedAt: number;
}

export interface LedgerActivityItem {
  txId: string;
  block: number;
  command: string;
  actorRole: Role | "relay";
  orgName?: string;
  at: number;
  status: "committed" | "rejected";
}
