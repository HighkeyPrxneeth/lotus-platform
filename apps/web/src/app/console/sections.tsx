// The list of console sections: their address, names, icon, navigation group, which roles may
// open them and the code to load for each. The router, sidebar, tab bar and command palette are
// all built from this one list.
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Boxes,
  Building2,
  FileCheck2,
  FilePlus2,
  FileText,
  FlaskConical,
  Grid3x3,
  Inbox,
  LayoutDashboard,
  Microscope,
  Package,
  PackageX,
  Plug,
  ScanLine,
  ScrollText,
  ShieldAlert,
  Truck,
  Undo2,
  Users,
} from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import type { Role, Workspace } from "@/lib/api/types";

export type SectionGroup = "Workspace" | "Operations" | "Safety" | "Consortium" | "Network";

export interface ConsoleSection {
  /** URL segment under /console and the folder name in src/features/console/. */
  id: string;
  label: string;
  /** Page title shown by the section's PageHeader. */
  title: string;
  description: string;
  icon: ReactNode;
  group: SectionGroup;
  roles: readonly Role[];
  /** Only shown when the API runs in sandbox mode. */
  sandboxOnly?: boolean;
  /** Small number next to the nav item, e.g. shipments waiting for this organization. */
  count?: (workspace: Workspace) => number;
  load: () => Promise<{ default: ComponentType }>;
}

/**
 * Every staff role. The role "regulator" is shown to people as "Safety authority" (lib/roles.ts).
 */
const everyone = [
  "manufacturer",
  "distributor",
  "pharmacy",
  "prescriber",
  "regulator",
  "operator",
  "auditor",
] as const;

/** Shipments addressed to this organization that it has not accepted yet (returns excluded). */
const pendingIncoming = (workspace: Workspace) =>
  workspace.shipments.filter(
    (shipment) =>
      shipment.toOrgId === workspace.user.orgId &&
      shipment.status === "pending" &&
      shipment.kind !== "return",
  ).length;

/** Returned stock on its way to this organization, waiting to be accepted. */
const pendingReturns = (workspace: Workspace) =>
  workspace.shipments.filter(
    (shipment) =>
      shipment.toOrgId === workspace.user.orgId &&
      shipment.status === "pending" &&
      shipment.kind === "return",
  ).length;

/**
 * Every console section, in navigation order. A role sees the sections that list it. Adding a
 * section = one entry here + a folder in src/features/console/<id>/ with a default export.
 */
export const sections: ConsoleSection[] = [
  {
    id: "overview",
    label: "Overview",
    title: "Overview",
    description: "Your live records, pending decisions and next actions.",
    icon: <LayoutDashboard />,
    group: "Workspace",
    roles: everyone,
    load: () => import("@/features/console/overview"),
  },
  {
    id: "lots",
    label: "Lots",
    title: "Products & lots",
    description:
      "Register immutable batch identity, expiry, initial units and the certificate of analysis.",
    icon: <Package />,
    group: "Operations",
    roles: ["manufacturer"],
    load: () => import("@/features/console/lots"),
  },
  {
    id: "shipments",
    label: "Shipments",
    title: "Shipments",
    description:
      "Every unit you send stays in transit until the receiving organization accepts it.",
    icon: <Truck />,
    group: "Operations",
    roles: ["manufacturer"],
    load: () => import("@/features/console/shipments"),
  },
  {
    id: "incoming",
    label: "Incoming",
    title: "Incoming stock",
    description: "Stock counts as received only after your organization accepts it.",
    icon: <ArrowDownToLine />,
    group: "Operations",
    roles: ["distributor", "pharmacy"],
    count: pendingIncoming,
    load: () => import("@/features/console/incoming"),
  },
  {
    id: "outgoing",
    label: "Outgoing",
    title: "Outgoing stock",
    description: "Send available stock to approved pharmacies with a two-sided custody record.",
    icon: <ArrowUpFromLine />,
    group: "Operations",
    roles: ["distributor"],
    load: () => import("@/features/console/outgoing"),
  },
  {
    id: "counter",
    label: "Counter",
    title: "Dispensing counter",
    description:
      "Scan the patient’s code, then scan or choose the pack. Hand over only after a committed receipt.",
    icon: <ScanLine />,
    group: "Operations",
    roles: ["pharmacy"],
    load: () => import("@/features/console/counter"),
  },
  {
    id: "inventory",
    label: "Inventory",
    title: "Inventory",
    description: "Available, in transit, quarantined, dispensed and lost quantities stay distinct.",
    icon: <Boxes />,
    group: "Operations",
    roles: ["manufacturer", "distributor", "pharmacy", "auditor"],
    load: () => import("@/features/console/inventory"),
  },
  {
    id: "returns",
    label: "Returns",
    title: "Returns & quarantine",
    description: "Returned or recalled stock stays quarantined until a documented disposition.",
    icon: <Undo2 />,
    group: "Operations",
    roles: ["manufacturer", "distributor", "pharmacy"],
    count: pendingReturns,
    load: () => import("@/features/console/returns"),
  },
  {
    id: "losses",
    label: "Losses",
    title: "Stock losses",
    description:
      "Record damaged, expired or missing units with a reason, so every unit is accounted for.",
    icon: <PackageX />,
    group: "Operations",
    roles: ["manufacturer", "distributor", "pharmacy"],
    load: () => import("@/features/console/losses"),
  },
  {
    id: "transfers",
    label: "Transfers",
    title: "Permit transfers",
    description: "Move a patient’s remaining entitlement to another pharmacy with their consent.",
    icon: <ArrowLeftRight />,
    group: "Operations",
    roles: ["pharmacy"],
    load: () => import("@/features/console/transfers"),
  },
  {
    id: "documents",
    label: "Documents",
    title: "Documents",
    description:
      "Certificates and manifests, encrypted at rest with their digests recorded on the ledger.",
    icon: <FileText />,
    group: "Operations",
    roles: ["manufacturer", "distributor", "pharmacy"],
    load: () => import("@/features/console/documents"),
  },
  {
    id: "prescribe",
    label: "Issue permit",
    title: "Issue a permit",
    description: "Prescribe with a fresh single-use credential, so prescriptions stay unlinkable.",
    icon: <FilePlus2 />,
    group: "Operations",
    roles: ["prescriber"],
    load: () => import("@/features/console/prescribe"),
  },
  {
    id: "permits",
    label: "Active permits",
    title: "Active permits",
    description: "Permits you issued, their remaining balance and the pharmacy they are bound to.",
    icon: <FileCheck2 />,
    group: "Operations",
    roles: ["prescriber"],
    load: () => import("@/features/console/permits"),
  },
  {
    id: "investigations",
    label: "Investigations",
    title: "Safety investigations",
    description:
      "Anonymous, proof-backed side-effect reports per lot. Eligibility is proven; causation is not.",
    icon: <Microscope />,
    group: "Safety",
    roles: ["regulator"],
    load: () => import("@/features/console/investigations"),
  },
  {
    id: "recalls",
    label: "Recalls",
    title: "Recalls",
    description:
      "An authorized recall blocks further dispensing and reaches affected patients privately.",
    icon: <ShieldAlert />,
    group: "Safety",
    roles: ["regulator"],
    load: () => import("@/features/console/recalls"),
  },
  {
    id: "regions",
    label: "Regional view",
    title: "Regional view",
    description:
      "Where recalled stock was dispensed, with small counts suppressed to protect patients.",
    icon: <Grid3x3 />,
    group: "Safety",
    roles: ["regulator"],
    load: () => import("@/features/console/regions"),
  },
  {
    id: "imports",
    label: "Recall sources",
    title: "Recall sources",
    description:
      "Match official openFDA enforcement notices to exact registered products and lots.",
    icon: <Inbox />,
    group: "Safety",
    roles: ["regulator"],
    load: () => import("@/features/console/imports"),
  },
  {
    id: "replay",
    label: "Replay lab",
    title: "Replay lab",
    description: "Replay a recorded recall notice against staged lots in the isolated sandbox.",
    icon: <FlaskConical />,
    group: "Safety",
    roles: ["regulator"],
    sandboxOnly: true,
    load: () => import("@/features/console/replay"),
  },
  {
    id: "organizations",
    label: "Organizations",
    title: "Organizations",
    description: "The approved organizations in this consortium, their type, facility and region.",
    icon: <Building2 />,
    group: "Consortium",
    roles: ["operator"],
    load: () => import("@/features/console/organizations"),
  },
  {
    id: "staff",
    label: "Staff access",
    title: "Staff access",
    description: "Invite staff to an organization and revoke access when people leave.",
    icon: <Users />,
    group: "Consortium",
    roles: ["operator"],
    load: () => import("@/features/console/staff"),
  },
  {
    id: "integrations",
    label: "Integrations",
    title: "Integrations",
    description: "Ledger, gateway and document storage connections, with measured evidence.",
    icon: <Plug />,
    group: "Network",
    roles: ["operator", "auditor"],
    load: () => import("@/features/console/integrations"),
  },
  {
    id: "audit",
    label: "Audit",
    title: "Audit journal",
    description: "A durable record of every committed operation and who performed it.",
    icon: <ScrollText />,
    group: "Network",
    roles: ["operator", "auditor"],
    load: () => import("@/features/console/audit"),
  },
];

/** The sections a role may open, leaving out sandbox-only ones unless the API runs a sandbox. */
export function sectionsFor(role: Role, sandbox = false): ConsoleSection[] {
  return sections.filter(
    (section) => section.roles.includes(role) && (!section.sandboxOnly || sandbox),
  );
}

export const sectionById = (id: string | undefined) =>
  sections.find((section) => section.id === id);
