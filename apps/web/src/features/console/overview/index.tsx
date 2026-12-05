// The console's "Overview" page, shown to every role: four headline numbers, a role-specific
// panel, next actions and the latest custody trail for supply roles, active recalls and the lots
// this organization can see.
import { Package, ShieldAlert } from "lucide-react";
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  CustodyTrail,
  DataTable,
  EmptyState,
  Hash,
  PageHeader,
  Section,
  Stat,
  StatusPill,
  type Column,
} from "@/design";
import type { Lot, Recall, Workspace } from "@/lib/api/types";
import { useWorkspace } from "@/lib/api/queries";
import { custodySteps } from "@/lib/console/custody";
import { formatDate, isExpired } from "@/lib/format";
import { recallClassNames, roleName } from "@/lib/roles";
import { heldLots } from "@/lib/console/supply";
import { NextActions } from "./NextActions";
import { RolePanel } from "./RolePanel";
import { overviewStats, type OverviewStat } from "./stats";

function lotStatusPill(lot: Lot) {
  if (lot.recallId) return <StatusPill tone="danger">Recalled</StatusPill>;
  if (isExpired(lot.expiry)) return <StatusPill tone="warning">Expired</StatusPill>;
  return <StatusPill tone="success">Active</StatusPill>;
}

const lotColumns: Column<Lot>[] = [
  {
    id: "name",
    header: "Medicine",
    primary: true,
    sortValue: (lot) => lot.name,
    cell: (lot) => (
      <div className="min-w-0">
        <div className="truncate font-medium text-fg">{lot.name}</div>
        <div className="truncate text-sm text-fg-subtle">{lot.manufacturer}</div>
      </div>
    ),
  },
  {
    id: "lot",
    header: "Lot",
    sortValue: (lot) => lot.lotNumber,
    cell: (lot) => <Hash value={lot.lotNumber} label="Lot number" head={12} tail={4} />,
  },
  {
    id: "expiry",
    header: "Expiry",
    sortValue: (lot) => lot.expiry,
    cell: (lot) => formatDate(lot.expiry),
  },
  { id: "status", header: "Status", cell: lotStatusPill },
];

/** Roles that hold stock, so they get next actions beside the custody trail. */
const SUPPLY_ROLES: readonly string[] = ["manufacturer", "distributor", "pharmacy"];

/** Downstream organizations see the registry's lots only once stock reaches them. */
function visibleLots(workspace: Workspace) {
  const { role } = workspace.user;
  if (role !== "distributor" && role !== "pharmacy") return workspace.lots;
  return heldLots(workspace).map(({ lot }) => lot);
}

/**
 * The lot this organization shipped or received most recently; otherwise the newest registered lot.
 */
function latestLot(workspace: Workspace): Lot | undefined {
  const ownOrgId = workspace.user.orgId;
  const latestShipment = [...workspace.shipments]
    .filter((shipment) => shipment.fromOrgId === ownOrgId || shipment.toOrgId === ownOrgId)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  const shippedLot = workspace.lots.find((lot) => lot.id === latestShipment?.lotId);
  if (shippedLot) return shippedLot;
  return [...workspace.lots].sort((a, b) => b.registeredAt - a.registeredAt)[0];
}

function LatestCustody({ workspace }: { workspace: Workspace }) {
  const lot = latestLot(workspace);
  if (!lot) return null;
  const roleOf = (orgId: string) =>
    workspace.organizations.find((organization) => organization.id === orgId)?.type;
  // The trail shows each hop by role (manufacturer, distributor, pharmacy); returns travel back up
  // the chain and are left out.
  const movements = workspace.shipments
    .filter((shipment) => shipment.lotId === lot.id && shipment.kind !== "return")
    .map((shipment) => ({
      fromRole: roleOf(shipment.fromOrgId),
      toRole: roleOf(shipment.toOrgId),
      status: shipment.status,
    }));
  return (
    <Card>
      <CardHeader
        title="Latest lot custody"
        description={`${lot.name} · lot ${lot.lotNumber}`}
        actions={lot.recallId ? <Badge tone="danger">Recalled</Badge> : undefined}
      />
      <CardBody className="pt-2">
        <CustodyTrail steps={custodySteps(movements, { dispensed: lot.dispenseRecords })} />
      </CardBody>
    </Card>
  );
}

export default function OverviewSection() {
  const workspaceQuery = useWorkspace();
  const workspace = workspaceQuery.data;
  const stats = workspace ? overviewStats(workspace) : null;
  const recalls = workspace?.recalls ?? [];

  return (
    <>
      <PageHeader
        eyebrow={workspace ? `${roleName(workspace.user.role)} workspace` : undefined}
        title="Overview"
        description="Your live records, pending decisions and next actions."
      />
      <HeadlineStats stats={stats} />

      {workspace && <RolePanel workspace={workspace} />}

      {workspace && <ActionsAndCustody workspace={workspace} />}

      {recalls.length > 0 && (
        <Section
          title="Recalls"
          description="Lots with an immutable recall on the ledger."
          className="mt-8"
        >
          <div className="grid gap-2">
            {recalls.map((recall) => (
              <RecallCard
                key={recall.id}
                recall={recall}
                lot={workspace?.lots.find((lot) => lot.id === recall.lotId)}
              />
            ))}
          </div>
        </Section>
      )}

      <Section title="Lots" description="Every lot visible to your organization." className="mt-8">
        <DataTable
          caption="Lots"
          columns={lotColumns}
          rows={workspace ? visibleLots(workspace) : undefined}
          rowKey={(lot) => lot.id}
          loading={workspaceQuery.isPending}
          initialSort={{ id: "expiry", direction: "asc" }}
          empty={
            <EmptyState
              icon={<Package aria-hidden />}
              title="No lots yet"
              description="Lots appear here once a manufacturer registers them and stock reaches your organization."
            />
          }
        />
      </Section>
    </>
  );
}

/** The four headline numbers, or four loading placeholders until the workspace arrives. */
function HeadlineStats({ stats }: { stats: OverviewStat[] | null }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {(stats ?? Array.from({ length: 4 }, () => null)).map((stat, index) =>
        stat ? (
          <Stat
            key={stat.label}
            label={stat.label}
            value={stat.value}
            hint={stat.hint}
            icon={stat.icon}
            tone={stat.tone}
          />
        ) : (
          <Stat key={index} label="Loading" value="" loading />
        ),
      )}
    </div>
  );
}

/**
 * Supply roles get next actions beside the latest custody trail. Other roles see only the custody
 * trail, and only once there is a lot to show.
 */
function ActionsAndCustody({ workspace }: { workspace: Workspace }) {
  if (SUPPLY_ROLES.includes(workspace.user.role)) {
    // lg:*:only:col-span-2: when LatestCustody has no lot to show (it renders nothing), the next
    // actions card is the only child and takes the full row.
    return (
      <div className="mt-8 grid grid-cols-1 items-start gap-4 lg:grid-cols-[3fr_2fr] lg:*:only:col-span-2">
        <NextActions workspace={workspace} />
        <LatestCustody workspace={workspace} />
      </div>
    );
  }
  if (workspace.lots.length === 0) return null;
  return (
    <div className="mt-8">
      <LatestCustody workspace={workspace} />
    </div>
  );
}

function RecallCard({ recall, lot }: { recall: Recall; lot: Lot | undefined }) {
  return (
    <Card tone="danger" className="flex items-start gap-3 p-4">
      <ShieldAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-fg">{lot?.name ?? "Recalled lot"}</span>
          <Badge tone="danger">{recallClassNames[recall.classification]}</Badge>
        </div>
        <p className="mt-1 text-base text-fg-muted">{recall.reason}</p>
      </div>
      <span className="shrink-0 text-sm text-fg-subtle">{formatDate(recall.issuedAt)}</span>
    </Card>
  );
}
