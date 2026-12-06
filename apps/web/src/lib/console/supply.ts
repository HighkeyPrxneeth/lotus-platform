// Selectors and rules shared by the manufacturer, distributor and pharmacy screens: lot states,
// stock lookups, return rules, quantity checks and what accepting a shipment would change.
// Quantities are whole units kept as bigint, because the ledger stores them as decimal strings
// that can be larger than a JavaScript number holds exactly.
import type { Lot, Organization, Shipment, Stock, Workspace } from "@/lib/api/types";
import { custodySteps } from "./custody";
import { formatQuantity, isExpired, nowSeconds } from "@/lib/format";

type LotState = "active" | "recalled" | "expired";

/** A recall outranks expiry: a recalled lot shows as recalled even after it expires. */
export const lotState = (lot: Pick<Lot, "recallId" | "expiry">, now = nowSeconds()): LotState => {
  if (lot.recallId) return "recalled";
  if (isExpired(lot.expiry, now)) return "expired";
  return "active";
};

/** A ledger quantity as bigint. A missing or empty value counts as zero. */
export const toUnits = (value: string | undefined | null) => BigInt(value || "0");

/** The total of several quantities. */
export const sumUnits = (values: (string | bigint)[]) =>
  values.reduce<bigint>((total, value) => total + BigInt(value), 0n);

const DAY = 86_400;

/** Whole days left until expiry, rounded up (negative once expired). */
export const daysUntil = (expiry: number, now = nowSeconds()) => Math.ceil((expiry - now) / DAY);

/** Lots this close to expiry are flagged, but can still move and be dispensed. */
const EXPIRING_SOON_DAYS = 90;

export const expiresSoon = (lot: Pick<Lot, "expiry">, now = nowSeconds()) => {
  const days = daysUntil(lot.expiry, now);
  return days > 0 && days <= EXPIRING_SOON_DAYS;
};

// Lookups: find lots, organizations and stock in the workspace the API sent.

export const lotById = (workspace: Workspace, id: string) =>
  workspace.lots.find((lot) => lot.id === id);

const organizationById = (workspace: Workspace, id: string) =>
  workspace.organizations.find((org) => org.id === id);

/** An organization's name, with a placeholder for one the viewer cannot see. */
export const orgName = (workspace: Workspace, id: string) =>
  organizationById(workspace, id)?.name ?? "Unknown organization";

/** One organization's stock record for a lot (the viewer's own by default). */
export const stockOf = (workspace: Workspace, lotId: string, orgId = workspace.user.orgId) =>
  workspace.stocks.find((stock) => stock.lotId === lotId && stock.orgId === orgId);

/** Every stock record of the viewer's organization. */
export const ownStocks = (workspace: Workspace) =>
  workspace.stocks.filter((stock) => stock.orgId === workspace.user.orgId);

export interface HeldLot {
  lot: Lot;
  stock: Stock;
}

/** Lots the organization holds, optionally narrowed by a stock condition. */
export function heldLots(
  workspace: Workspace,
  keep: (held: HeldLot) => boolean = () => true,
): HeldLot[] {
  return ownStocks(workspace).flatMap((stock) => {
    const lot = lotById(workspace, stock.lotId);
    return lot && keep({ lot, stock }) ? [{ lot, stock }] : [];
  });
}

/** Lots with stock that may still move forward: not recalled, not expired. */
export const shippableLots = (workspace: Workspace) =>
  heldLots(
    workspace,
    ({ lot, stock }) => lotState(lot) === "active" && toUnits(stock.available) > 0n,
  );

/** Anything that can leave as a return, including recalled and expired stock. */
export const returnableLots = (workspace: Workspace) =>
  heldLots(
    workspace,
    ({ stock }) => toUnits(stock.available) > 0n || toUnits(stock.quarantine) > 0n,
  );

/** A single return draws from one bucket, so its size is capped by the larger of the two. */
export const returnLimit = (stock: Stock) => {
  const available = toUnits(stock.available);
  const quarantine = toUnits(stock.quarantine);
  return available > quarantine ? available : quarantine;
};

/** Which bucket the ledger will draw a return from: quarantine whenever it covers the quantity. */
export const returnSource = (stock: Stock, units: bigint): "quarantine" | "available" =>
  toUnits(stock.quarantine) >= units ? "quarantine" : "available";

/** Organizations of the given types that stock can be sent to: everyone but the viewer's own. */
export const stockRecipients = (workspace: Workspace, ...types: Organization["type"][]) =>
  workspace.organizations.filter(
    (org) => types.includes(org.type) && org.id !== workspace.user.orgId,
  );

/** The organization that most recently delivered this lot to the viewer, for return defaults. */
export function supplierOf(workspace: Workspace, lotId: string): string | undefined {
  const deliveries = workspace.shipments.filter(
    (shipment) =>
      shipment.lotId === lotId &&
      shipment.kind === "shipment" &&
      shipment.status === "accepted" &&
      shipment.toOrgId === workspace.user.orgId,
  );
  const newestFirst = deliveries.sort((a, b) => b.createdAt - a.createdAt);
  return newestFirst[0]?.fromOrgId;
}

/** The custody trail for a lot, from the shipments the viewer can see (returns left out). */
export function lotCustody(workspace: Workspace, lot: Lot) {
  const roleOf = (id: string) => organizationById(workspace, id)?.type;
  const movements = workspace.shipments
    .filter((shipment) => shipment.lotId === lot.id && shipment.kind !== "return")
    .map((shipment) => ({
      fromRole: roleOf(shipment.fromOrgId),
      toRole: roleOf(shipment.toOrgId),
      status: shipment.status,
    }));
  return custodySteps(movements, { dispensed: lot.dispenseRecords });
}

/** The ledger's limit on how many digits a quantity may have. */
const MAX_QUANTITY_DIGITS = 18;

/** The same rule the ledger applies, reported inline before anything is submitted. */
export function quantityError(raw: string, max?: bigint): string | undefined {
  const value = raw.trim();
  if (!value) return "Enter a quantity.";
  if (!/^[0-9]+$/.test(value)) return "Use whole base units, digits only.";
  // Digits only and no leading zero: this rules out 0 as well as "007".
  if (!/^[1-9]/.test(value)) return "Enter at least 1 unit.";
  if (value.length > MAX_QUANTITY_DIGITS) return "That quantity is too large.";
  if (max !== undefined && BigInt(value) > max)
    return `Only ${formatQuantity(max)} ${max === 1n ? "unit is" : "units are"} available.`;
  return undefined;
}

export interface StockChange {
  label: string;
  before: bigint;
  after: bigint;
}

interface DecisionImpact {
  /** Rows for the viewer's own stock. */
  changes: StockChange[];
  /** What happens at the other end, in a sentence. */
  sender: string;
  /** Set when a recall or expiry diverts accepted stock into quarantine. */
  diverted?: "return" | "recalled" | "expired";
}

/**
 * Why accepted units would go to quarantine instead of available stock: the shipment is a return,
 * or the lot is recalled or expired. Undefined when they go to available stock.
 */
function divertedBecause(shipment: Shipment, state: LotState): DecisionImpact["diverted"] {
  if (shipment.kind === "return") return "return";
  if (state === "active") return undefined;
  return state;
}

/** What accepting or rejecting a shipment does to stock, mirroring the ledger's `receive`. */
export function decisionImpact(
  workspace: Workspace,
  shipment: Shipment,
  action: "accept" | "reject",
): DecisionImpact {
  const units = toUnits(shipment.quantity);
  const sender = orgName(workspace, shipment.fromOrgId);
  const stock = stockOf(workspace, shipment.lotId);
  const lot = lotById(workspace, shipment.lotId);
  const available = toUnits(stock?.available);
  const quarantine = toUnits(stock?.quarantine);
  const state = lot ? lotState(lot) : "active";
  const diverted = divertedBecause(shipment, state);

  if (action === "reject")
    return {
      changes: [
        { label: "Your available stock", before: available, after: available },
        { label: "Your quarantine", before: quarantine, after: quarantine },
      ],
      sender: `${formatQuantity(units)} units go back to ${sender}’s ${
        shipment.sourceBucket === "quarantine" ? "quarantine" : "available stock"
      }. Nothing is added to yours.`,
      diverted,
    };
  return {
    changes: diverted
      ? [
          { label: "Your available stock", before: available, after: available },
          { label: "Your quarantine", before: quarantine, after: quarantine + units },
        ]
      : [
          { label: "Your available stock", before: available, after: available + units },
          { label: "Your quarantine", before: quarantine, after: quarantine },
        ],
    sender: `${sender}’s in-transit units clear. Custody of ${formatQuantity(units)} units moves to your organization.`,
    diverted,
  };
}

/** The stock buckets a lot's units can sit in at one organization. */
export type BucketKey =
  "available" | "inTransit" | "quarantine" | "dispensed" | "returned" | "shrinkage";

/** Display order, label and legend color of each bucket. */
export const BUCKETS: { key: BucketKey; label: string; swatch: string }[] = [
  { key: "available", label: "Available", swatch: "bg-accent" },
  { key: "inTransit", label: "In transit", swatch: "bg-info" },
  { key: "quarantine", label: "Quarantine", swatch: "bg-warning" },
  { key: "dispensed", label: "Dispensed", swatch: "bg-fg-subtle" },
  { key: "returned", label: "Returned", swatch: "bg-accent/45" },
  { key: "shrinkage", label: "Lost", swatch: "bg-danger" },
];

/**
 * Bucket values for display. A pharmacy's `returned` is a running total that already includes
 * returns still in transit, so those units are counted once, under "In transit".
 */
export function bucketValues(stock: Stock): Record<BucketKey, bigint> {
  const inTransit = toUnits(stock.inTransit);
  const returned = toUnits(stock.returned) - inTransit;
  return {
    available: toUnits(stock.available),
    inTransit,
    quarantine: toUnits(stock.quarantine),
    dispensed: toUnits(stock.dispensed),
    returned: returned > 0n ? returned : 0n,
    shrinkage: toUnits(stock.shrinkage),
  };
}
