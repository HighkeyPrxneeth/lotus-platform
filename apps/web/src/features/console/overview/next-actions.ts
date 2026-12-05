/**
 * The "Next actions" list on the Overview page for manufacturers, distributors and pharmacies:
 * what the organization should do next, most urgent first. Each suggestion comes from one small
 * function below, checked in order of urgency.
 */
import type { Workspace } from "@/lib/api/types";
import { formatQuantity } from "@/lib/format";
import {
  daysUntil,
  expiresSoon,
  heldLots,
  lotState,
  ownStocks,
  shippableLots,
  sumUnits,
  toUnits,
  type HeldLot,
} from "@/lib/console/supply";

export interface NextAction {
  id: string;
  title: string;
  detail: string;
  to: string;
  label: string;
  tone: "danger" | "warning" | "accent";
}

/** "1 lot", "3 lots". */
const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

/** Total available units across some held lots, formatted for display. */
const availableUnits = (held: HeldLot[]) =>
  formatQuantity(sumUnits(held.map(({ stock }) => stock.available)));

function recalledStockAction(held: HeldLot[]): NextAction | null {
  const recalled = held.filter(
    ({ lot, stock }) => lotState(lot) === "recalled" && toUnits(stock.available) > 0n,
  );
  if (!recalled.length) return null;
  return {
    id: "recalled",
    title: `Pull ${availableUnits(recalled)} recalled units from your shelves`,
    detail: `${plural(recalled.length, "lot")} under recall still in available stock.`,
    to: "/console/inventory",
    label: "Quarantine",
    tone: "danger",
  };
}

function expiredStockAction(held: HeldLot[]): NextAction | null {
  const expired = held.filter(
    ({ lot, stock }) => lotState(lot) === "expired" && toUnits(stock.available) > 0n,
  );
  if (!expired.length) return null;
  return {
    id: "expired",
    title: `Remove ${plural(expired.length, "expired lot")} from available stock`,
    detail: "Expired stock can’t be dispensed or shipped.",
    to: "/console/inventory",
    label: "Quarantine",
    tone: "danger",
  };
}

/** Pending deliveries addressed to this organization: forward shipments and returns. */
function pendingDeliveries(workspace: Workspace) {
  const waiting = workspace.shipments.filter(
    (shipment) => shipment.status === "pending" && shipment.toOrgId === workspace.user.orgId,
  );
  return {
    incoming: waiting.filter((shipment) => shipment.kind === "shipment"),
    returns: waiting.filter((shipment) => shipment.kind === "return"),
  };
}

function incomingAction(incomingCount: number): NextAction | null {
  if (!incomingCount) return null;
  return {
    id: "incoming",
    title: `Decide on ${plural(incomingCount, "incoming shipment")}`,
    detail: "Units join your stock only after you accept them.",
    to: "/console/incoming",
    label: "Review",
    tone: "warning",
  };
}

function returnsAction(returnsCount: number): NextAction | null {
  if (!returnsCount) return null;
  return {
    id: "returns",
    title: `Decide on ${plural(returnsCount, "return")}`,
    detail: "Accepted returns go to quarantine.",
    to: "/console/returns",
    label: "Review",
    tone: "warning",
  };
}

function quarantineAction(workspace: Workspace): NextAction | null {
  const quarantined = sumUnits(ownStocks(workspace).map((stock) => stock.quarantine));
  if (quarantined <= 0n) return null;
  return {
    id: "quarantine",
    title: `Resolve ${formatQuantity(quarantined)} quarantined units`,
    detail: "Send them back, or destroy them with a documented reason.",
    to: "/console/returns",
    label: "Open",
    tone: "warning",
  };
}

function expiringSoonAction(held: HeldLot[]): NextAction | null {
  // expiresSoon flags anything within 90 days; only the last 30 days make it a next action.
  const expiring = held.filter(
    ({ lot, stock }) =>
      toUnits(stock.available) > 0n && expiresSoon(lot) && daysUntil(lot.expiry) <= 30,
  );
  if (!expiring.length) return null;
  return {
    id: "expiring",
    title: `Use ${plural(expiring.length, "lot")} expiring within 30 days`,
    detail: "Dispense or move these first.",
    to: "/console/inventory",
    label: "Inventory",
    tone: "warning",
  };
}

/** The everyday next step for the role: register or ship, forward, or open the counter. */
function roleAction(workspace: Workspace): NextAction | null {
  const { role, orgId } = workspace.user;
  // Active lots with available units: what can be shipped, forwarded or dispensed now.
  const ready = shippableLots(workspace);
  if (role === "manufacturer") {
    if (!workspace.lots.some((lot) => lot.manufacturerId === orgId)) {
      return {
        id: "register",
        title: "Register your first lot",
        detail: "Add its product code, lot number, expiry and base units.",
        to: "/console/lots",
        label: "Register",
        tone: "accent",
      };
    }
    if (!ready.length) return null;
    return {
      id: "ship",
      title: `Ship stock from ${plural(ready.length, "lot")}`,
      detail: `${availableUnits(ready)} units available.`,
      to: "/console/shipments",
      label: "Ship",
      tone: "accent",
    };
  }
  if (!ready.length) return null;
  if (role === "distributor") {
    return {
      id: "forward",
      title: `Forward stock from ${plural(ready.length, "lot")}`,
      detail: `${availableUnits(ready)} units ready for pharmacies.`,
      to: "/console/outgoing",
      label: "Forward",
      tone: "accent",
    };
  }
  if (role === "pharmacy") {
    return {
      id: "counter",
      title: "Open the dispensing counter",
      detail: `${availableUnits(ready)} units ready to dispense.`,
      to: "/console/counter",
      label: "Open",
      tone: "accent",
    };
  }
  return null;
}

/** What this organization should do next, most urgent first. */
export function nextActions(workspace: Workspace): NextAction[] {
  const held = heldLots(workspace);
  const { incoming, returns } = pendingDeliveries(workspace);
  const candidates = [
    recalledStockAction(held),
    expiredStockAction(held),
    incomingAction(incoming.length),
    returnsAction(returns.length),
    quarantineAction(workspace),
    expiringSoonAction(held),
    roleAction(workspace),
  ];
  return candidates.filter((action): action is NextAction => action !== null);
}
