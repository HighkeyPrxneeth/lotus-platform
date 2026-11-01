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
import type { Lot, Workspace } from "@/lib/api/types";
import { useWorkspace } from "@/lib/api/queries";
import { custodySteps } from "@/lib/console/custody";
import { formatDate, isExpired } from "@/lib/format";
import { recallClassNames, roleName } from "@/lib/roles";
import { heldLots } from "@/lib/console/supply";
import { NextActions } from "./NextActions";
import { RolePanel } from "./RolePanel";
import { overviewStats } from "./stats";

function lotState(lot: Lot) {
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
  { id: "status", header: "Status", cell: lotState },
];

const SUPPLY_ROLES: readonly string[] = ["manufacturer", "distributor", "pharmacy"];

/** Downstream organizations see the registry's lots only once stock reaches them. */
function visibleLots(workspace: Workspace) {
  const { role } = workspace.user;
  if (role !== "distributor" && role !== "pharmacy") return workspace.lots;
  return heldLots(workspace).map(({ lot }) => lot);
}

function LatestCustody({ workspace }: { workspace: Workspace }) {
  // The lot this organization handled most recently; otherwise the newest registered lot.
  const orgId = workspace.user.orgId;
  const latestShipment = [...workspace.shipments]
    .filter((s) => s.fromOrgId === orgId || s.toOrgId === orgId)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  const lot =
    workspace.lots.find((l) => l.id === latestShipment?.lotId) ??
    [...workspace.lots].sort((a, b) => b.registeredAt - a.registeredAt)[0];
  if (!lot) return null;
  const roleOf = (orgId: string) => workspace.organizations.find((o) => o.id === orgId)?.type;
  const movements = workspace.shipments
    .filter((s) => s.lotId === lot.id && s.kind !== "return")
    .map((s) => ({ fromRole: roleOf(s.fromOrgId), toRole: roleOf(s.toOrgId), status: s.status }));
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
  const workspace = useWorkspace();
  const data = workspace.data;
  const stats = data ? overviewStats(data) : null;
  const recalled = data?.recalls ?? [];

  return (
    <>
      <PageHeader
        eyebrow={data ? `${roleName(data.user.role)} workspace` : undefined}
        title="Overview"
        description="Your live records, pending decisions and next actions."
      />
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

      {data && <RolePanel workspace={data} />}

      {data && SUPPLY_ROLES.includes(data.user.role) ? (
        <div className="mt-8 grid grid-cols-1 items-start gap-4 lg:grid-cols-[3fr_2fr] lg:*:only:col-span-2">
          <NextActions workspace={data} />
          <LatestCustody workspace={data} />
        </div>
      ) : (
        data &&
        data.lots.length > 0 && (
          <div className="mt-8">
            <LatestCustody workspace={data} />
          </div>
        )
      )}

      {recalled.length > 0 && (
        <Section
          title="Recalls"
          description="Lots with an immutable recall on the ledger."
          className="mt-8"
        >
          <div className="grid gap-2">
            {recalled.map((recall) => {
              const lot = data?.lots.find((l) => l.id === recall.lotId);
              return (
                <Card key={recall.id} tone="danger" className="flex items-start gap-3 p-4">
                  <ShieldAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-fg">{lot?.name ?? "Recalled lot"}</span>
                      <Badge tone="danger">{recallClassNames[recall.classification]}</Badge>
                    </div>
                    <p className="mt-1 text-base text-fg-muted">{recall.reason}</p>
                  </div>
                  <span className="shrink-0 text-sm text-fg-subtle">
                    {formatDate(recall.issuedAt)}
                  </span>
                </Card>
              );
            })}
          </div>
        </Section>
      )}

      <Section title="Lots" description="Every lot visible to your organization." className="mt-8">
        <DataTable
          caption="Lots"
          columns={lotColumns}
          rows={data ? visibleLots(data) : undefined}
          rowKey={(lot) => lot.id}
          loading={workspace.isPending}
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
