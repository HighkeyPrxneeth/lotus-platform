/**
 * "Active permits" for prescribers: every permit this prescriber issued, with its remaining
 * balance, expiry, the pharmacy it is bound to and its status. No patient appears anywhere, by
 * design.
 */
import { CalendarClock, FileCheck2, FilePlus2, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import {
  Button,
  Callout,
  DataTable,
  EmptyState,
  Hash,
  PageHeader,
  Stat,
  StatusPill,
  Tabs,
  TabsList,
  TabsTrigger,
  type Column,
  type Tone,
} from "@/design";
import { useWorkspace } from "@/lib/api/queries";
import type { Permit, Workspace } from "@/lib/api/types";
import { formatDate, formatQuantity, nowSeconds } from "@/lib/format";
import {
  permitState,
  permitStateLabels,
  productKey,
  type PermitState,
} from "@/lib/console/permits";

/** The status pill's color for each permit state. */
const stateTones: Record<PermitState, Tone> = {
  active: "success",
  exhausted: "neutral",
  expired: "warning",
};

/** Active permits ending within this many days are counted as expiring. */
const EXPIRING_DAYS = 14;

type StatusFilter = "all" | PermitState;

function countInState(permits: Permit[], state: PermitState) {
  return permits.filter((permit) => permitState(permit) === state).length;
}

/** "120 of 300" with a thin bar showing the share still left to dispense. */
function Remaining({ permit }: { permit: Permit }) {
  const total = BigInt(permit.quantity);
  const remaining = BigInt(permit.balance);
  // Whole percent, worked out in bigint so very large quantities stay exact.
  const remainingPercent = total > 0n ? Number((remaining * 100n) / total) : 0;
  return (
    <div className="inline-block w-28 max-w-full text-right sm:text-left">
      <div className="text-fg">
        {formatQuantity(remaining)}
        <span className="text-fg-subtle"> of {formatQuantity(total)}</span>
      </div>
      <div className="mt-1 h-1 overflow-hidden rounded-full bg-surface-3" aria-hidden>
        <div className="h-full rounded-full bg-accent" style={{ width: `${remainingPercent}%` }} />
      </div>
    </div>
  );
}

function permitColumns(workspace: Workspace): Column<Permit>[] {
  // A permit names a product (namespace and code), so its name comes from any registered lot of it.
  const productNames = new Map(workspace.lots.map((lot) => [productKey(lot), lot.name]));
  const pharmacyName = (orgId: string | null) =>
    workspace.organizations.find((organization) => organization.id === orgId)?.name ?? null;
  return [
    {
      id: "product",
      header: "Product",
      primary: true,
      sortValue: (permit) => productNames.get(productKey(permit)) ?? permit.code,
      cell: (permit) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-fg">
            {productNames.get(productKey(permit)) ?? "Unregistered product"}
          </div>
          <div className="truncate text-sm font-normal text-fg-subtle">{productKey(permit)}</div>
        </div>
      ),
    },
    {
      id: "remaining",
      header: "Remaining",
      sortValue: (permit) => BigInt(permit.balance),
      cell: (permit) => <Remaining permit={permit} />,
    },
    {
      id: "expiry",
      header: "Expires",
      sortValue: (permit) => permit.expiry,
      cell: (permit) => formatDate(permit.expiry),
    },
    {
      id: "pharmacy",
      header: "Pharmacy",
      // A permit is bound to the pharmacy that first dispenses against it.
      sortValue: (permit) => pharmacyName(permit.boundOrgId) ?? "",
      cell: (permit) =>
        pharmacyName(permit.boundOrgId) ?? <span className="text-fg-subtle">Not bound yet</span>,
    },
    {
      id: "status",
      header: "Status",
      sortValue: (permit) => permitState(permit),
      cell: (permit) => {
        const state = permitState(permit);
        return <StatusPill tone={stateTones[state]}>{permitStateLabels[state]}</StatusPill>;
      },
    },
    {
      id: "permit",
      header: "Permit id",
      hideOnMobile: true,
      cell: (permit) => <Hash value={permit.id} label="Permit id" />,
    },
  ];
}

export default function PermitsSection() {
  const workspaceQuery = useWorkspace();
  const workspace = workspaceQuery.data;
  const loading = workspaceQuery.isPending;
  const [filter, setFilter] = useState<StatusFilter>("all");
  const permits = useMemo(() => workspace?.permits ?? [], [workspace]);
  const columns = useMemo(() => (workspace ? permitColumns(workspace) : []), [workspace]);
  const shownPermits =
    filter === "all" ? permits : permits.filter((permit) => permitState(permit) === filter);

  return (
    <>
      <PageHeader
        title="Active permits"
        description="Permits you issued, their remaining balance and the pharmacy each one is bound to."
        actions={
          <Button asChild leadingIcon={<FilePlus2 aria-hidden />}>
            <Link to="/console/prescribe">Issue a permit</Link>
          </Button>
        }
      />
      <PermitStats permits={permits} loading={loading} />
      <Callout
        tone="neutral"
        icon={<ShieldCheck aria-hidden />}
        title="There is no patient on this page, by design"
        className="mt-4"
      >
        A permit records a product, a quantity and a credential commitment. A pharmacy binds to it
        at the first dispense and the patient’s identity is never recorded.
      </Callout>
      <StatusTabs permits={permits} value={filter} onChange={setFilter} />
      <DataTable
        caption="Issued permits"
        columns={columns}
        rows={shownPermits}
        rowKey={(permit) => permit.id}
        loading={loading}
        initialSort={{ id: "expiry", direction: "asc" }}
        empty={
          <EmptyState
            icon={<FileCheck2 aria-hidden />}
            title={filter === "all" ? "No permits issued yet" : "No permits with this status"}
            description={
              filter === "all"
                ? "A permit authorizes a product and quantity until a date. Issue one to give a patient their credential."
                : "Choose another status to see the rest of your permits."
            }
            action={
              filter === "all" ? (
                <Button asChild variant="secondary">
                  <Link to="/console/prescribe">Issue the first permit</Link>
                </Button>
              ) : undefined
            }
          />
        }
      />
    </>
  );
}

/** The three counts across the top of the page. */
function PermitStats({ permits, loading }: { permits: Permit[]; loading: boolean }) {
  const expiringBefore = nowSeconds() + EXPIRING_DAYS * 86_400;
  const expiringCount = permits.filter(
    (permit) => permitState(permit) === "active" && permit.expiry <= expiringBefore,
  ).length;
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Stat
        label="Active"
        value={countInState(permits, "active")}
        hint="Unexpired with balance left"
        icon={<FileCheck2 aria-hidden />}
        loading={loading}
      />
      <Stat
        label={`Expiring in ${EXPIRING_DAYS} days`}
        value={expiringCount}
        hint="Patients may need a new permit"
        icon={<CalendarClock aria-hidden />}
        tone={expiringCount ? "warning" : "default"}
        loading={loading}
      />
      <Stat
        label="Issued in total"
        value={permits.length}
        hint={`${countInState(permits, "exhausted")} fully dispensed, ${countInState(permits, "expired")} expired`}
        loading={loading}
      />
    </div>
  );
}

/** Filters the table by permit status; each tab shows how many permits it holds. */
function StatusTabs({
  permits,
  value,
  onChange,
}: {
  permits: Permit[];
  value: StatusFilter;
  onChange: (filter: StatusFilter) => void;
}) {
  return (
    <Tabs
      value={value}
      onValueChange={(next) => onChange(next as StatusFilter)}
      className="mt-6 mb-4"
    >
      <TabsList aria-label="Filter permits by status">
        <TabsTrigger value="all" count={permits.length}>
          All
        </TabsTrigger>
        <TabsTrigger value="active" count={countInState(permits, "active")}>
          Active
        </TabsTrigger>
        <TabsTrigger value="exhausted" count={countInState(permits, "exhausted")}>
          Fully dispensed
        </TabsTrigger>
        <TabsTrigger value="expired" count={countInState(permits, "expired")}>
          Expired
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );
}
