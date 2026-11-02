/**
 * Read models over ledger state.
 *
 * Each projection is written once against a prefix reader and has two entry points:
 * - `snapshot(repo, actor)` / `publicFeed(repo, …)` list only the key prefixes they need;
 * - `projectSnapshot(entities, actor)` / `projectPublicFeed(entities, …)` take an already-loaded
 *   map of entities.
 * Both entry points return identical results for the same state.
 */
import type {
  Actor,
  ActorIdentity,
  AdverseEventReport,
  DispenseReceipt,
  KeyPrefix,
  Leaf,
  LedgerDocument,
  Lot,
  Organization,
  PendingLeaf,
  Permit,
  Recall,
  Shipment,
  Stock,
  StockAdjustment,
} from "./model.ts";
import type { Repository } from "./state.ts";

/** Loaded entities keyed by full ledger key. */
export type Entities = Readonly<Record<string, unknown>>;
type Entry = readonly [key: string, value: unknown];
type PrefixReader = (prefix: KeyPrefix) => Entry[];

export interface PublicFeedOptions {
  network: string;
  checkedAt: number;
  anonymityFloor: number;
}

const LOT_PUBLIC_FIELDS = [
  "id",
  "name",
  "code",
  "namespace",
  "lotNumber",
  "expiry",
  "documentId",
  "registeredAt",
  "recallId",
] as const;
const RECALL_PUBLIC_FIELDS = [
  "id",
  "lotId",
  "classification",
  "reason",
  "instructions",
  "documentId",
  "issuedAt",
] as const;
const LEAF_PUBLIC_FIELDS = ["lotId", "commitment", "leafIndex", "segment"] as const;

/** Prefixes the public feed reads. */
export const PUBLIC_FEED_PREFIXES: readonly KeyPrefix[] = [
  "org:",
  "lot:",
  "recall:",
  "leaf:",
  "pending:",
  "root:",
];

export type PublicLot = Partial<Pick<Lot, (typeof LOT_PUBLIC_FIELDS)[number]>> & {
  manufacturer: string;
};

export interface PublicFeed {
  lots: PublicLot[];
  recalls: Partial<Pick<Recall, (typeof RECALL_PUBLIC_FIELDS)[number]>>[];
  leaves: Partial<Leaf>[];
  /** Fills not yet in a tree: a phone can see them, but can't prove against them yet. */
  pending: PendingLeaf[];
  roots: { key: string }[];
  network: string;
  checkedAt: number;
  anonymityFloor: number;
}

export interface RegionalRelease {
  recallId: string;
  cells: { region: number; records: number | null; suppressed: boolean }[];
}

/** A lot with its totals, which come from the pharmacies' own stock records. */
export type LotView = Lot & {
  manufacturer: string;
  dispensedUnits: string;
  dispenseRecords: number;
};

export interface Snapshot {
  organizations: Organization[];
  lots: LotView[];
  stocks: Stock[];
  shipments: Shipment[];
  permits: Permit[];
  receipts: DispenseReceipt[];
  recalls: (Recall & { cutoffRecords: number })[];
  reports: AdverseEventReport[];
  regions: RegionalRelease[];
  actors: Actor[];
  adjustments: StockAdjustment[];
  documents: LedgerDocument[];
}

function publicFields<F extends string>(
  record: object,
  fields: readonly F[],
): Partial<Record<F, unknown>> {
  return Object.fromEntries(
    fields
      .filter((field) => Object.hasOwn(record, field))
      .map((field) => [field, (record as Record<string, unknown>)[field]]),
  ) as Partial<Record<F, unknown>>;
}

const manufacturerName = (lot: Lot, organizations: readonly Organization[]): string =>
  organizations.find((organization) => organization.id === lot.manufacturerId)?.name ||
  "Registered manufacturer";

/** The public view of a lot: identity, expiry and recall status, never quantities or counters. */
export function publicLot(lot: Lot, organizations: readonly Organization[] = []): PublicLot {
  return {
    ...(publicFields(lot, LOT_PUBLIC_FIELDS) as Partial<Lot>),
    manufacturer: manufacturerName(lot, organizations),
  };
}

const valuesOf = <T>(entries: Entry[]): T[] => entries.map(([, value]) => value as T);

/**
 * The release boundary shared by every ledger backend: an explicit allow-list per entity, so
 * unknown or newly added fields stay private by default. Membership leaves are public because
 * patients need them to build Merkle paths locally.
 */
function buildPublicFeed(
  read: PrefixReader,
  { network, checkedAt, anonymityFloor }: PublicFeedOptions,
): PublicFeed {
  const organizations = valuesOf<Organization>(read("org:"));
  return {
    lots: valuesOf<Lot>(read("lot:")).map((lot) => publicLot(lot, organizations)),
    recalls: valuesOf<Recall>(read("recall:")).map(
      (recall) => publicFields(recall, RECALL_PUBLIC_FIELDS) as Partial<Recall>,
    ),
    leaves: valuesOf<Leaf>(read("leaf:")).map(
      (leaf) => publicFields(leaf, LEAF_PUBLIC_FIELDS) as Partial<Leaf>,
    ),
    pending: valuesOf<PendingLeaf>(read("pending:")).map(({ lotId, commitment }) => ({
      lotId,
      commitment,
    })),
    roots: read("root:").map(([key]) => ({ key })),
    network,
    checkedAt,
    anonymityFloor,
  };
}

/** Prefixes a staff snapshot reads for `actor`; anything the role can't see is never loaded. */
export function snapshotPrefixes(actor: ActorIdentity): KeyPrefix[] {
  const prefixes: KeyPrefix[] = [
    "org:",
    "lot:",
    "recall:",
    "stock:",
    "shipment:",
    "adjustment:",
    "document:",
  ];
  if (actor.role === "prescriber" || actor.role === "pharmacy") prefixes.push("permit:");
  if (actor.role === "pharmacy" || actor.role === "regulator") prefixes.push("receipt:");
  if (actor.role === "regulator") prefixes.push("report:");
  if (actor.role === "operator") prefixes.push("actor:");
  return prefixes;
}

/** Workspace view for one staff actor, scoped to what that role and organization may see. */
function buildSnapshot(read: PrefixReader, actor: ActorIdentity): Snapshot {
  const organizations = valuesOf<Organization>(read("org:")).filter((o) => o.active);
  const allStocks = valuesOf<Stock>(read("stock:"));
  const lots = valuesOf<Lot>(read("lot:")).map((lot) => {
    const held = allStocks.filter((stock) => stock.lotId === lot.id);
    return {
      ...lot,
      manufacturer: manufacturerName(lot, organizations),
      dispensedUnits: held.reduce((sum, stock) => sum + BigInt(stock.dispensed), 0n).toString(),
      dispenseRecords: held.reduce((sum, stock) => sum + stock.fills, 0),
    };
  });
  // Dispensing stops at a recall, so the lot's total is what the recall covers.
  const recalls = valuesOf<Recall>(read("recall:")).map((recall) => ({
    ...recall,
    cutoffRecords: lots.find((lot) => lot.id === recall.lotId)?.dispenseRecords ?? 0,
  }));
  const oversight = actor.role === "operator" || actor.role === "auditor";
  const stocks = allStocks.filter((stock) => oversight || stock.orgId === actor.orgId);
  const shipments = valuesOf<Shipment>(read("shipment:")).filter(
    (shipment) =>
      oversight || shipment.fromOrgId === actor.orgId || shipment.toOrgId === actor.orgId,
  );
  const permits =
    actor.role === "prescriber"
      ? valuesOf<Permit>(read("permit:")).filter((permit) => permit.prescriberId === actor.orgId)
      : actor.role === "pharmacy"
        ? valuesOf<Permit>(read("permit:")).filter((permit) => permit.boundOrgId === actor.orgId)
        : [];
  const receipts =
    actor.role === "pharmacy"
      ? valuesOf<DispenseReceipt>(read("receipt:")).filter((r) => r.orgId === actor.orgId)
      : [];
  const isRegulator = actor.role === "regulator";
  return {
    organizations,
    lots,
    stocks,
    shipments,
    permits,
    receipts,
    recalls,
    reports: isRegulator ? valuesOf<AdverseEventReport>(read("report:")) : [],
    regions: isRegulator
      ? regionalRelease(valuesOf<DispenseReceipt>(read("receipt:")), recalls)
      : [],
    actors:
      actor.role === "operator"
        ? valuesOf<Actor>(read("actor:")).filter((a) => a.role !== "relay")
        : [],
    adjustments: valuesOf<StockAdjustment>(read("adjustment:")).filter(
      (adjustment) => oversight || adjustment.orgId === actor.orgId,
    ),
    // Anonymous report envelopes have no owner, and stay out of every listing.
    documents: valuesOf<LedgerDocument>(read("document:")).filter(
      (document) =>
        document.ownerOrgId !== null &&
        (oversight || isRegulator || document.ownerOrgId === actor.orgId),
    ),
  };
}

/**
 * Per-region dispense counts for each recall, with small-cell suppression: any region with fewer
 * than 5 records is hidden, and if exactly one region is hidden the next smallest is hidden too,
 * so the hidden count can't be recovered by subtraction from the total.
 */
export function regionalRelease(
  receipts: readonly Pick<DispenseReceipt, "lotId" | "region">[],
  recalls: readonly Pick<Recall, "id" | "lotId">[],
): RegionalRelease[] {
  return recalls.map((recall) => {
    const counts = new Map<number, number>();
    for (const receipt of receipts.filter((r) => r.lotId === recall.lotId))
      counts.set(receipt.region, (counts.get(receipt.region) || 0) + 1);
    const entries = [...counts].sort((a, b) => a[0] - b[0]);
    const small = entries.filter(([, records]) => records < 5);
    const hide = new Set(small.map(([region]) => region));
    if (small.length === 1 && entries.length > 1)
      hide.add(entries.filter(([region]) => !hide.has(region)).sort((a, b) => a[1] - b[1])[0]![0]);
    return {
      recallId: recall.id,
      cells: entries.map(([region, records]) => ({
        region,
        records: hide.has(region) ? null : records,
        suppressed: hide.has(region),
      })),
    };
  });
}

function entityMapReader(entities: Entities): PrefixReader {
  return (prefix) => Object.entries(entities).filter(([key]) => key.startsWith(prefix));
}

/**
 * Reader over entities that carry their own key in `_key` (as the local store and the Fabric
 * contract load them); `_key` is stripped from what the projection sees.
 */
function keyedValuesReader(entities: Entities): PrefixReader {
  return (prefix) =>
    Object.values(entities)
      .filter((value) => (value as { _key?: string })._key?.startsWith(prefix))
      .map((value) => {
        const { _key, ...rest } = value as { _key: string };
        return [_key, rest] as const;
      });
}

/** Lists each prefix once, in key order, and serves the projection from memory. */
async function preload(repo: Repository, prefixes: readonly KeyPrefix[]): Promise<PrefixReader> {
  const loaded = new Map<string, Entry[]>();
  await Promise.all(
    prefixes.map(async (prefix) => {
      const listed = await repo.list<unknown>(prefix);
      const entries = Object.keys(listed)
        .sort()
        .map((key): Entry => {
          const { _key, ...value } = listed[key] as { _key?: string };
          return [key, value];
        });
      loaded.set(prefix, entries);
    }),
  );
  return (prefix) => {
    const entries = loaded.get(prefix);
    if (!entries) throw new Error(`Projection read prefix ${prefix} without listing it first.`);
    return entries;
  };
}

export const projectPublicFeed = (entities: Entities, options: PublicFeedOptions): PublicFeed =>
  buildPublicFeed(entityMapReader(entities), options);

export const projectSnapshot = (entities: Entities, actor: ActorIdentity): Snapshot =>
  buildSnapshot(keyedValuesReader(entities), actor);

export async function publicFeed(
  repo: Repository,
  options: PublicFeedOptions,
): Promise<PublicFeed> {
  return buildPublicFeed(await preload(repo, PUBLIC_FEED_PREFIXES), options);
}

export async function snapshot(repo: Repository, actor: ActorIdentity): Promise<Snapshot> {
  return buildSnapshot(await preload(repo, snapshotPrefixes(actor)), actor);
}
