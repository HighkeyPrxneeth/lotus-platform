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

const sum = (values: string[]) => values.reduce((total, value) => total + BigInt(value || "0"), 0n);

const unitsAvailable = (own: Stock[]): OverviewStat => ({
  label: "Units available",
  value: formatQuantity(sum(own.map((s) => s.available))),
  hint: `${formatQuantity(sum(own.map((s) => s.quarantine)))} in quarantine`,
  icon: <Boxes />,
});

const waitingOnYou = (count: number): OverviewStat => ({
  label: "Waiting on you",
  value: String(count),
  hint: count ? "Shipments to accept or reject" : "Nothing waiting",
  icon: <Truck />,
  tone: count ? "warning" : "default",
});

/** The four headline numbers for a role's overview. */
export function overviewStats(workspace: Workspace): OverviewStat[] {
  const { user } = workspace;
  const own = workspace.stocks.filter((s) => s.orgId === user.orgId);
  const pendingIn = workspace.shipments.filter(
    (s) => s.toOrgId === user.orgId && s.status === "pending",
  ).length;
  const pendingOut = workspace.shipments.filter(
    (s) => s.fromOrgId === user.orgId && s.status === "pending",
  ).length;
  const activeRecalls = workspace.recalls.length;
  const recallStat: OverviewStat = {
    label: "Active recalls",
    value: String(activeRecalls),
    hint: activeRecalls ? "Dispensing is blocked for these lots" : "No recalled lots",
    icon: <ShieldAlert />,
    tone: activeRecalls ? "danger" : "default",
  };

  switch (user.role) {
    case "operator":
      return [
        {
          label: "Organizations",
          value: String(workspace.organizations.length),
          icon: <Building2 />,
        },
        {
          label: "Staff accounts",
          value: String(workspace.actors.filter((a) => a.active).length),
          icon: <Users />,
        },
        { label: "Registered lots", value: String(workspace.lots.length), icon: <Package /> },
        recallStat,
      ];
    case "regulator": {
      const signals = workspace.lots.filter((l) => l.safetySignal).length;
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
    case "prescriber": {
      const active = workspace.permits.filter(
        (p) => p.expiry > nowSeconds() && BigInt(p.balance) > 0n,
      ).length;
      return [
        { label: "Permits issued", value: String(workspace.permits.length), icon: <FileCheck2 /> },
        {
          label: "Active permits",
          value: String(active),
          hint: "Unexpired with balance left",
          icon: <FileCheck2 />,
        },
        { label: "Registered lots", value: String(workspace.lots.length), icon: <Package /> },
        recallStat,
      ];
    }
    case "auditor": {
      const open = workspace.shipments.filter((s) => s.status === "pending").length;
      return [
        { label: "Registered lots", value: String(workspace.lots.length), icon: <Package /> },
        {
          label: "Shipments on record",
          value: String(workspace.shipments.length),
          icon: <Truck />,
        },
        {
          label: "Custody in progress",
          value: String(open),
          hint: open ? "Waiting for the recipient" : "Nothing in transit",
          icon: <Boxes />,
        },
        recallStat,
      ];
    }
    case "manufacturer": {
      const lots = workspace.lots.filter((lot) => lot.manufacturerId === user.orgId);
      const recalled = lots.filter((lot) => lot.recallId).length;
      return [
        {
          label: "Lots registered",
          value: String(lots.length),
          hint: lots.length
            ? `${lots.filter((lot) => !lot.recallId && lot.expiry > nowSeconds()).length} active`
            : "Register your first lot",
          icon: <Package />,
        },
        unitsAvailable(own),
        {
          label: "Units in transit",
          value: formatQuantity(sum(own.map((s) => s.inTransit))),
          hint: pendingOut ? `${pendingOut} awaiting a decision` : "Nothing in transit",
          icon: <Truck />,
        },
        {
          label: "Recalled lots",
          value: String(recalled),
          hint: recalled ? "Stock can only move as a return" : "None of your lots",
          icon: <ShieldAlert />,
          tone: recalled ? "danger" : "default",
        },
      ];
    }
    case "pharmacy": {
      const recalledHeld = own.filter(
        (s) => BigInt(s.available) > 0n && workspace.lots.find((l) => l.id === s.lotId)?.recallId,
      ).length;
      return [
        waitingOnYou(pendingIn),
        unitsAvailable(own),
        {
          label: "Fills recorded",
          value: String(workspace.receipts.length),
          hint: `${formatQuantity(sum(own.map((s) => s.dispensed)))} units dispensed`,
          icon: <Pill />,
        },
        {
          label: "Recalled lots on shelf",
          value: String(recalledHeld),
          hint: recalledHeld ? "Move these to quarantine" : "None in available stock",
          icon: <ShieldAlert />,
          tone: recalledHeld ? "danger" : "default",
        },
      ];
    }
    case "distributor": {
      const quarantine = sum(own.map((s) => s.quarantine));
      return [
        waitingOnYou(pendingIn),
        unitsAvailable(own),
        {
          label: "Outgoing in transit",
          value: String(pendingOut),
          hint: pendingOut ? "Waiting for the pharmacy" : "Nothing in transit",
          icon: <Truck />,
        },
        {
          label: "Units in quarantine",
          value: formatQuantity(quarantine),
          hint: quarantine ? "Waiting for disposition" : "Nothing held back",
          icon: <ShieldAlert />,
          tone: quarantine ? "warning" : "default",
        },
      ];
    }
    default:
      return [
        unitsAvailable(own),
        waitingOnYou(pendingIn),
        { label: "Outgoing in transit", value: String(pendingOut), icon: <Truck /> },
        recallStat,
      ];
  }
}
