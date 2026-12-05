/**
 * The four headline numbers at the top of the console's Overview page. Each role gets its own
 * set, built by one function per role below.
 */
import {
  Boxes,
  Building2,
  FileCheck2,
  Package,
  Pill,
  ShieldAlert,
  Truck,
  Users,
  Activity,
} from "lucide-react";
import type { ReactNode } from "react";
import type { Stock, Workspace } from "@/lib/api/types";
import { formatQuantity, nowSeconds } from "@/lib/format";

export interface OverviewStat {
  label: string;
  value: string;
  hint?: string;
  icon: ReactNode;
  tone?: "default" | "warning" | "danger" | "success";
}

/** Adds up quantities, which travel as decimal strings; an empty string counts as 0. */
const totalUnits = (values: string[]) =>
  values.reduce((total, value) => total + BigInt(value || "0"), 0n);

const unitsAvailable = (ownStock: Stock[]): OverviewStat => ({
  label: "Units available",
  value: formatQuantity(totalUnits(ownStock.map((stock) => stock.available))),
  hint: `${formatQuantity(totalUnits(ownStock.map((stock) => stock.quarantine)))} in quarantine`,
  icon: <Boxes />,
});

const waitingOnYou = (count: number): OverviewStat => ({
  label: "Waiting on you",
  value: String(count),
  hint: count ? "Shipments to accept or reject" : "Nothing waiting",
  icon: <Truck />,
  tone: count ? "warning" : "default",
});

/** Figures several roles share, worked out once per render. */
interface StatContext {
  workspace: Workspace;
  /** This organization's stock records, one per lot. */
  ownStock: Stock[];
  /** Pending shipments coming to this organization. */
  pendingIn: number;
  /** Pending shipments this organization sent. */
  pendingOut: number;
  recallStat: OverviewStat;
}

function recallCountStat(workspace: Workspace): OverviewStat {
  const activeRecalls = workspace.recalls.length;
  return {
    label: "Active recalls",
    value: String(activeRecalls),
    hint: activeRecalls ? "Dispensing is blocked for these lots" : "No recalled lots",
    icon: <ShieldAlert />,
    tone: activeRecalls ? "danger" : "default",
  };
}

function operatorStats({ workspace, recallStat }: StatContext): OverviewStat[] {
  return [
    {
      label: "Organizations",
      value: String(workspace.organizations.length),
      icon: <Building2 />,
    },
    {
      label: "Staff accounts",
      value: String(workspace.actors.filter((actor) => actor.active).length),
      icon: <Users />,
    },
    { label: "Registered lots", value: String(workspace.lots.length), icon: <Package /> },
    recallStat,
  ];
}

function regulatorStats({ workspace, recallStat }: StatContext): OverviewStat[] {
  const signals = workspace.lots.filter((lot) => lot.safetySignal).length;
  return [
    { label: "Registered lots", value: String(workspace.lots.length), icon: <Package /> },
    {
      label: "Safety signals",
      value: String(signals),
      hint: signals ? "Lots above the report threshold" : "No lot above threshold",
      icon: <Activity />,
      tone: signals ? "warning" : "default",
    },
    {
      label: "Anonymous reports",
      value: String(workspace.reports.length),
      icon: <FileCheck2 />,
    },
    recallStat,
  ];
}

function prescriberStats({ workspace, recallStat }: StatContext): OverviewStat[] {
  const activePermits = workspace.permits.filter(
    (permit) => permit.expiry > nowSeconds() && BigInt(permit.balance) > 0n,
  ).length;
  return [
    { label: "Permits issued", value: String(workspace.permits.length), icon: <FileCheck2 /> },
    {
      label: "Active permits",
      value: String(activePermits),
      hint: "Unexpired with balance left",
      icon: <FileCheck2 />,
    },
    { label: "Registered lots", value: String(workspace.lots.length), icon: <Package /> },
    recallStat,
  ];
}

function auditorStats({ workspace, recallStat }: StatContext): OverviewStat[] {
  const inProgress = workspace.shipments.filter((shipment) => shipment.status === "pending").length;
  return [
    { label: "Registered lots", value: String(workspace.lots.length), icon: <Package /> },
    {
      label: "Shipments on record",
      value: String(workspace.shipments.length),
      icon: <Truck />,
    },
    {
      label: "Custody in progress",
      value: String(inProgress),
      hint: inProgress ? "Waiting for the recipient" : "Nothing in transit",
      icon: <Boxes />,
    },
    recallStat,
  ];
}

function manufacturerStats({ workspace, ownStock, pendingOut }: StatContext): OverviewStat[] {
  const ownLots = workspace.lots.filter((lot) => lot.manufacturerId === workspace.user.orgId);
  const recalledCount = ownLots.filter((lot) => lot.recallId).length;
  const activeCount = ownLots.filter((lot) => !lot.recallId && lot.expiry > nowSeconds()).length;
  return [
    {
      label: "Lots registered",
      value: String(ownLots.length),
      hint: ownLots.length ? `${activeCount} active` : "Register your first lot",
      icon: <Package />,
    },
    unitsAvailable(ownStock),
    {
      label: "Units in transit",
      value: formatQuantity(totalUnits(ownStock.map((stock) => stock.inTransit))),
      hint: pendingOut ? `${pendingOut} awaiting a decision` : "Nothing in transit",
      icon: <Truck />,
    },
    {
      label: "Recalled lots",
      value: String(recalledCount),
      hint: recalledCount ? "Stock can only move as a return" : "None of your lots",
      icon: <ShieldAlert />,
      tone: recalledCount ? "danger" : "default",
    },
  ];
}

function pharmacyStats({ workspace, ownStock, pendingIn }: StatContext): OverviewStat[] {
  // Recalled lots that still have units in available stock instead of quarantine.
  const recalledOnShelf = ownStock.filter((stock) => {
    if (BigInt(stock.available) <= 0n) return false;
    return Boolean(workspace.lots.find((lot) => lot.id === stock.lotId)?.recallId);
  }).length;
  return [
    waitingOnYou(pendingIn),
    unitsAvailable(ownStock),
    {
      label: "Fills recorded",
      value: String(workspace.receipts.length),
      hint: `${formatQuantity(totalUnits(ownStock.map((stock) => stock.dispensed)))} units dispensed`,
      icon: <Pill />,
    },
    {
      label: "Recalled lots on shelf",
      value: String(recalledOnShelf),
      hint: recalledOnShelf ? "Move these to quarantine" : "None in available stock",
      icon: <ShieldAlert />,
      tone: recalledOnShelf ? "danger" : "default",
    },
  ];
}

function distributorStats({ ownStock, pendingIn, pendingOut }: StatContext): OverviewStat[] {
  const quarantined = totalUnits(ownStock.map((stock) => stock.quarantine));
  return [
    waitingOnYou(pendingIn),
    unitsAvailable(ownStock),
    {
      label: "Outgoing in transit",
      value: String(pendingOut),
      hint: pendingOut ? "Waiting for the pharmacy" : "Nothing in transit",
      icon: <Truck />,
    },
    {
      label: "Units in quarantine",
      value: formatQuantity(quarantined),
      hint: quarantined ? "Waiting for disposition" : "Nothing held back",
      icon: <ShieldAlert />,
      tone: quarantined ? "warning" : "default",
    },
  ];
}

/** A general set for any role without its own. */
function fallbackStats({
  ownStock,
  pendingIn,
  pendingOut,
  recallStat,
}: StatContext): OverviewStat[] {
  return [
    unitsAvailable(ownStock),
    waitingOnYou(pendingIn),
    { label: "Outgoing in transit", value: String(pendingOut), icon: <Truck /> },
    recallStat,
  ];
}

/** The four headline numbers for a role's overview. */
export function overviewStats(workspace: Workspace): OverviewStat[] {
  const { user } = workspace;
  const context: StatContext = {
    workspace,
    ownStock: workspace.stocks.filter((stock) => stock.orgId === user.orgId),
    pendingIn: workspace.shipments.filter(
      (shipment) => shipment.toOrgId === user.orgId && shipment.status === "pending",
    ).length,
    pendingOut: workspace.shipments.filter(
      (shipment) => shipment.fromOrgId === user.orgId && shipment.status === "pending",
    ).length,
    recallStat: recallCountStat(workspace),
  };

  switch (user.role) {
    case "operator":
      return operatorStats(context);
    case "regulator":
      return regulatorStats(context);
    case "prescriber":
      return prescriberStats(context);
    case "auditor":
      return auditorStats(context);
    case "manufacturer":
      return manufacturerStats(context);
    case "pharmacy":
      return pharmacyStats(context);
    case "distributor":
      return distributorStats(context);
    default:
      return fallbackStats(context);
  }
}
