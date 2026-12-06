// Read models over ledger state: the staff workspace snapshot and the public feed.
//
// Each projection is written once against a prefix reader (a function that returns every entry
// under one key prefix) and has two entry points:
// - `snapshot(repo, actor)` / `publicFeed(repo, …)` list only the key prefixes they need;
// - `projectSnapshot(entities, actor)` / `projectPublicFeed(entities, …)` take an already-loaded
//   map of entities.
// Both entry points return identical results for the same state.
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
/** One ledger entry: its full key and its stored value. */
type Entry = readonly [key: string, value: unknown];
type PrefixReader = (prefix: KeyPrefix) => Entry[];

export interface PublicFeedOptions {
  network: string;
  /** When the server answered, in milliseconds since 1970 (ledger record times are in seconds). */
  checkedAt: number;
  anonymityFloor: number;
}

/** Regions with fewer dispense records than this are hidden in the regional release. */
const SMALL_CELL_LIMIT = 5;

// The only fields of each entity the public feed may release.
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
  /** When the server answered, in milliseconds since 1970 (ledger record times are in seconds). */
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

/** A copy of `record` holding only the listed fields it actually has. */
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

/**
 * Workspace view for one staff actor, scoped to what that role and organization may see.
 * Operators and auditors have oversight: they see every organization's stock and movements.
 * A prefix is read only for roles that may see it (see `snapshotPrefixes`).
 */
function buildSnapshot(read: PrefixReader, actor: ActorIdentity): Snapshot {
  const organizations = valuesOf<Organization>(read("org:")).filter(
    (organization) => organization.active,
  );
  const allStocks = valuesOf<Stock>(read("stock:"));
  const lots = valuesOf<Lot>(read("lot:")).map((lot) => lotView(lot, organizations, allStocks));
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
  const permits = visiblePermits(read, actor);
  const receipts =
    actor.role === "pharmacy"
      ? valuesOf<DispenseReceipt>(read("receipt:")).filter(
          (receipt) => receipt.orgId === actor.orgId,
        )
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
    // The relay is a system actor, not staff, so the operator's list leaves it out.
    actors:
      actor.role === "operator"
        ? valuesOf<Actor>(read("actor:")).filter((listed) => listed.role !== "relay")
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
 * A lot with its manufacturer's name and the totals of every organization's stock record for it
 * (only pharmacies dispense, so the dispensed totals are the pharmacies').
 */
function lotView(lot: Lot, organizations: readonly Organization[], allStocks: Stock[]): LotView {
  const held = allStocks.filter((stock) => stock.lotId === lot.id);
  let dispensedUnits = 0n;
  let dispenseRecords = 0;
  for (const stock of held) {
    dispensedUnits += BigInt(stock.dispensed);
    dispenseRecords += stock.fills;
  }
  return {
    ...lot,
    manufacturer: manufacturerName(lot, organizations),
    dispensedUnits: dispensedUnits.toString(),
    dispenseRecords,
  };
}

/** Prescribers see the permits they wrote, pharmacies the permits bound to them, others none. */
function visiblePermits(read: PrefixReader, actor: ActorIdentity): Permit[] {
  if (actor.role === "prescriber")
    return valuesOf<Permit>(read("permit:")).filter(
      (permit) => permit.prescriberId === actor.orgId,
    );
  if (actor.role === "pharmacy")
    return valuesOf<Permit>(read("permit:")).filter((permit) => permit.boundOrgId === actor.orgId);
  return [];
}

/**
 * Per-region dispense counts for each recall, with small-cell suppression: a privacy rule for
 * published statistics that hides any count small enough to point at a few people. Any region
 * with fewer than 5 records is hidden, and if exactly one region is hidden the next smallest is
 * hidden too, so the hidden count can't be recovered by subtraction from the total.
 */
export function regionalRelease(
  receipts: readonly Pick<DispenseReceipt, "lotId" | "region">[],
  recalls: readonly Pick<Recall, "id" | "lotId">[],
): RegionalRelease[] {
  return recalls.map((recall) => {
    const counts = countRecordsByRegion(receipts, recall.lotId);
    const hidden = regionsToHide(counts);
    return {
      recallId: recall.id,
      cells: counts.map(([region, records]) => ({
        region,
        records: hidden.has(region) ? null : records,
        suppressed: hidden.has(region),
      })),
    };
  });
}

type RegionCount = [region: number, records: number];

/** How many of one lot's receipts fall in each region, in region order. */
function countRecordsByRegion(
  receipts: readonly Pick<DispenseReceipt, "lotId" | "region">[],
  lotId: string,
): RegionCount[] {
  const counts = new Map<number, number>();
  for (const receipt of receipts) {
    if (receipt.lotId !== lotId) continue;
    counts.set(receipt.region, (counts.get(receipt.region) || 0) + 1);
  }
  return [...counts].sort((a, b) => a[0] - b[0]);
}

/** The regions whose counts must not be published (see `regionalRelease`). */
function regionsToHide(counts: RegionCount[]): Set<number> {
  const hidden = new Set<number>();
  for (const [region, records] of counts) if (records < SMALL_CELL_LIMIT) hidden.add(region);
  // A single hidden cell equals the total minus the visible cells, so one more must go: the
  // smallest visible one (the lowest region number wins a tie).
  if (hidden.size === 1 && counts.length > 1) {
    const visible = counts.filter(([region]) => !hidden.has(region));
    const smallestVisible = visible.sort((a, b) => a[1] - b[1])[0]!;
    hidden.add(smallestVisible[0]);
  }
  return hidden;
}

/** Reader over a map keyed by full ledger key. */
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

/**
 * Lists each prefix once, in key order, and serves the projection from memory. Reading a prefix
 * that wasn't listed throws, which keeps `snapshotPrefixes` honest about what a role loads.
 */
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
