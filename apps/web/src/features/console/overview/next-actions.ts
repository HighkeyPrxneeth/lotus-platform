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
} from "@/lib/console/supply";

export interface NextAction {
  id: string;
  title: string;
  detail: string;
  to: string;
  label: string;
  tone: "danger" | "warning" | "accent";
}

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

/** What this organization should do next, most urgent first. */
export function nextActions(workspace: Workspace): NextAction[] {
  const { role, orgId } = workspace.user;
  const actions: NextAction[] = [];
  const shipments = workspace.shipments.filter(
    (s) => s.status === "pending" && s.toOrgId === orgId,
  );
  const incoming = shipments.filter((s) => s.kind === "shipment");
  const returns = shipments.filter((s) => s.kind === "return");
  const held = heldLots(workspace);

  const recalled = held.filter(
    ({ lot, stock }) => lotState(lot) === "recalled" && toUnits(stock.available) > 0n,
  );
  if (recalled.length) {
    const units = sumUnits(recalled.map(({ stock }) => stock.available));
    actions.push({
      id: "recalled",
      title: `Pull ${formatQuantity(units)} recalled units from your shelves`,
      detail: `${plural(recalled.length, "lot")} under recall still in available stock.`,
      to: "/console/inventory",
      label: "Quarantine",
      tone: "danger",
    });
  }
  const expired = held.filter(
    ({ lot, stock }) => lotState(lot) === "expired" && toUnits(stock.available) > 0n,
  );
  if (expired.length)
    actions.push({
      id: "expired",
      title: `Remove ${plural(expired.length, "expired lot")} from available stock`,
      detail: "Expired stock can’t be dispensed or shipped.",
      to: "/console/inventory",
      label: "Quarantine",
      tone: "danger",
    });
  if (incoming.length)
    actions.push({
      id: "incoming",
      title: `Decide on ${plural(incoming.length, "incoming shipment")}`,
      detail: "Units join your stock only after you accept them.",
      to: "/console/incoming",
      label: "Review",
      tone: "warning",
    });
  if (returns.length)
    actions.push({
      id: "returns",
      title: `Decide on ${plural(returns.length, "return")}`,
      detail: "Accepted returns go to quarantine.",
      to: "/console/returns",
      label: "Review",
      tone: "warning",
    });
  const quarantined = sumUnits(ownStocks(workspace).map((stock) => stock.quarantine));
  if (quarantined > 0n)
    actions.push({
      id: "quarantine",
      title: `Resolve ${formatQuantity(quarantined)} quarantined units`,
      detail: "Send them back, or destroy them with a documented reason.",
      to: "/console/returns",
      label: "Open",
      tone: "warning",
    });
  const expiring = held.filter(
    ({ lot, stock }) =>
      toUnits(stock.available) > 0n && expiresSoon(lot) && daysUntil(lot.expiry) <= 30,
  );
  if (expiring.length)
    actions.push({
      id: "expiring",
      title: `Use ${plural(expiring.length, "lot")} expiring within 30 days`,
      detail: "Dispense or move these first.",
      to: "/console/inventory",
      label: "Inventory",
      tone: "warning",
    });

  const ready = shippableLots(workspace);
  if (role === "manufacturer") {
    if (!workspace.lots.some((lot) => lot.manufacturerId === orgId))
      actions.push({
        id: "register",
        title: "Register your first lot",
        detail: "Add its product code, lot number, expiry and base units.",
        to: "/console/lots",
        label: "Register",
        tone: "accent",
      });
    else if (ready.length)
      actions.push({
        id: "ship",
        title: `Ship stock from ${plural(ready.length, "lot")}`,
        detail: `${formatQuantity(sumUnits(ready.map(({ stock }) => stock.available)))} units available.`,
        to: "/console/shipments",
        label: "Ship",
        tone: "accent",
      });
  }
  if (role === "distributor" && ready.length)
    actions.push({
      id: "forward",
      title: `Forward stock from ${plural(ready.length, "lot")}`,
      detail: `${formatQuantity(sumUnits(ready.map(({ stock }) => stock.available)))} units ready for pharmacies.`,
      to: "/console/outgoing",
      label: "Forward",
      tone: "accent",
    });
  if (role === "pharmacy" && ready.length)
    actions.push({
      id: "counter",
      title: "Open the dispensing counter",
      detail: `${formatQuantity(sumUnits(ready.map(({ stock }) => stock.available)))} units ready to dispense.`,
      to: "/console/counter",
      label: "Open",
      tone: "accent",
    });
  return actions;
}
