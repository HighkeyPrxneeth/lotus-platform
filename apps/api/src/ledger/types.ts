// The interface both ledgers implement (the local SQLite ledger and Hyperledger Fabric), so
// routes and services never need to know which one is running.
import type { LedgerMode } from "../config.ts";
import type {
  Actor,
  CommandResult,
  DomainOptions,
  PendingLeaf,
  PublicFeed,
  RegisteredActor,
  Snapshot,
} from "../types.ts";
import type { ActivityLog } from "../services/activity.ts";

/**
 * How commands reach the ledger: straight into SQLite, through FireFly (middleware that
 * submits Fabric transactions over a REST API), or through the Fabric Gateway (the peer
 * service a Fabric client connects to).
 */
type Transport = "sqlite" | "firefly" | "fabric-gateway";

export interface PeerStatus {
  name: string;
  org: string;
  status: "up" | "down";
}

/** Public ledger health. Built from a fixed set of fields; never carries secrets or records. */
export interface LedgerStatus {
  mode: LedgerMode;
  network: string;
  channel?: string;
  chaincode?: string;
  height: number;
  peers: PeerStatus[];
  firefly?: { status: "up" | "down"; namespaces: string[] };
  ipfs?: { status: "up" | "down"; peerId?: string };
  /** When the server answered, in milliseconds since 1970 (ledger record times are in seconds). */
  checkedAt: number;
}

export interface FireFlyHealth {
  configured: boolean;
  connected: boolean;
  error?: string;
}

/**
 * A ledger backend as the HTTP layer sees it. The local ledger commits to SQLite; the
 * Fabric ledger commits through FireFly or the Fabric Gateway and never falls back.
 */
export interface Ledger {
  readonly mode: LedgerMode;
  readonly transport: Transport;
  readonly options: DomainOptions;
  /** Committed-command feed behind /api/ledger/activity and /api/ledger/stream. */
  readonly activity: ActivityLog;

  run(
    actor: Actor,
    command: string,
    payload: Record<string, unknown>,
    requestId: string,
  ): Promise<CommandResult>;
  snapshot(actor: Actor): Promise<Snapshot>;
  publicFeed(): Promise<PublicFeed>;
  /** Fills waiting to be sealed, read directly so the sealer needn't load the whole feed. */
  pendingFills(): Promise<PendingLeaf[]>;
  /** Reads one entity. Fabric serves only the public projection of lots, orgs and documents. */
  get<T>(key: string, actor?: Actor): Promise<T | null>;
  /** The scope /api/public/verify reads custody through. */
  publicReader(): Actor;
  /** Chooses the first operator's id and checks the ledger can accept a first-run setup. */
  prepareOperatorSetup(): Promise<string>;
  /** Gives an invited staff member a ledger identity after their actor is registered. */
  enrollIdentity(operator: Actor, actor: Actor): Promise<void>;
  /** Writes a staff actor record directly; used for the first-run operator. */
  recordActor(actor: RegisteredActor): Promise<void>;
  /** Number of blocks: the journal length locally, the channel height on Fabric. */
  height(): Promise<number>;
  /** Ledger health; the status reader (services/status.ts) adds IPFS and the check time. */
  status(): Promise<Omit<LedgerStatus, "ipfs" | "checkedAt">>;
  fireflyHealth(): Promise<FireFlyHealth>;
  close(): Promise<void>;
}
