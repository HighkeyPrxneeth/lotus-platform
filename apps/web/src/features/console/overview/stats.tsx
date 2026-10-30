import {
  Boxes,
  Building2,
  FileCheck2,
  Package,
  ShieldAlert,
  Truck,
  Users,
  Activity,
} from "lucide-react";
import type { ReactNode } from "react";
import type { Workspace } from "@/lib/api/types";
import { formatQuantity, nowSeconds } from "@/lib/format";

export interface OverviewStat {
  label: string;
  value: string;
  hint?: string;
  icon: ReactNode;
  tone?: "default" | "warning" | "danger" | "success";
}

const sum = (values: string[]) => values.reduce((total, value) => total + BigInt(value || "0"), 0n);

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
    default:
      return [
        {
          label: "Units available",
          value: formatQuantity(sum(own.map((s) => s.available))),
          hint: `${formatQuantity(sum(own.map((s) => s.quarantine)))} in quarantine`,
          icon: <Boxes />,
        },
        {
          label: "Incoming",
          value: String(pendingIn),
          hint: pendingIn ? "Waiting for your acceptance" : "Nothing waiting",
          icon: <Truck />,
          tone: pendingIn ? "warning" : "default",
        },
        { label: "Outgoing in transit", value: String(pendingOut), icon: <Truck /> },
        recallStat,
      ];
  }
}
