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
import { permitState, permitStateLabels, productKey, type PermitState } from "@/lib/permits";

const stateTones: Record<PermitState, Tone> = {
  active: "success",
  exhausted: "neutral",
  expired: "warning",
};

const EXPIRING_DAYS = 14;

type Filter = "all" | PermitState;

function Remaining({ permit }: { permit: Permit }) {
  const total = BigInt(permit.quantity);
  const left = BigInt(permit.balance);
  const share = total > 0n ? Number((left * 100n) / total) : 0;
  return (
    <div className="inline-block w-28 max-w-full text-right sm:text-left">
      <div className="text-fg">
        {formatQuantity(left)}
        <span className="text-fg-subtle"> of {formatQuantity(total)}</span>
      </div>
      <div className="mt-1 h-1 overflow-hidden rounded-full bg-surface-3" aria-hidden>
        <div className="h-full rounded-full bg-accent" style={{ width: `${share}%` }} />
      </div>
    </div>
  );
}

function columnsFor(workspace: Workspace): Column<Permit>[] {
  const productNames = new Map(workspace.lots.map((lot) => [productKey(lot), lot.name]));
  const pharmacy = (id: string | null) =>
    workspace.organizations.find((o) => o.id === id)?.name ?? null;
  return [
    {
      id: "product",
      header: "Product",
      primary: true,
      sortValue: (p) => productNames.get(productKey(p)) ?? p.code,
      cell: (p) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-fg">
            {productNames.get(productKey(p)) ?? "Unregistered product"}
          </div>
          <div className="truncate text-sm font-normal text-fg-subtle">{productKey(p)}</div>
        </div>
      ),
    },
    {
      id: "remaining",
      header: "Remaining",
      sortValue: (p) => BigInt(p.balance),
      cell: (p) => <Remaining permit={p} />,
    },
    {
      id: "expiry",
      header: "Expires",
      sortValue: (p) => p.expiry,
      cell: (p) => formatDate(p.expiry),
    },
    {
      id: "pharmacy",
      header: "Pharmacy",
      sortValue: (p) => pharmacy(p.boundOrgId) ?? "",
      cell: (p) =>
        pharmacy(p.boundOrgId) ?? <span className="text-fg-subtle">Not bound yet</span>,
    },
    {
      id: "status",
      header: "Status",
      sortValue: (p) => permitState(p),
      cell: (p) => {
        const state = permitState(p);
        return <StatusPill tone={stateTones[state]}>{permitStateLabels[state]}</StatusPill>;
      },
    },
    {
      id: "permit",
      header: "Permit id",
      hideOnMobile: true,
      cell: (p) => <Hash value={p.id} label="Permit id" />,
    },
  ];
}

export default function PermitsSection() {
  const workspace = useWorkspace();
  const data = workspace.data;
  const [filter, setFilter] = useState<Filter>("all");
  const permits = useMemo(() => data?.permits ?? [], [data]);
  const columns = useMemo(() => (data ? columnsFor(data) : []), [data]);
  const count = (state: PermitState) => permits.filter((p) => permitState(p) === state).length;
  const soon = nowSeconds() + EXPIRING_DAYS * 86_400;
  const expiring = permits.filter(
    (p) => permitState(p) === "active" && p.expiry <= soon,
  ).length;
  const rows = filter === "all" ? permits : permits.filter((p) => permitState(p) === filter);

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
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat
          label="Active"
          value={count("active")}
          hint="Unexpired with balance left"
          icon={<FileCheck2 aria-hidden />}
          loading={workspace.isPending}
        />
        <Stat
          label={`Expiring in ${EXPIRING_DAYS} days`}
          value={expiring}
          hint="Patients may need a new permit"
          icon={<CalendarClock aria-hidden />}
          tone={expiring ? "warning" : "default"}
          loading={workspace.isPending}
        />
        <Stat
          label="Issued in total"
          value={permits.length}
          hint={`${count("exhausted")} fully dispensed, ${count("expired")} expired`}
          loading={workspace.isPending}
        />
      </div>
      <Callout
        tone="neutral"
        icon={<ShieldCheck aria-hidden />}
        title="There is no patient on this page, by design"
        className="mt-4"
      >
        A permit records a product, a quantity and a credential commitment. A pharmacy binds to it
        at the first dispense and the patient’s identity is never recorded.
      </Callout>
      <Tabs
        value={filter}
        onValueChange={(value) => setFilter(value as Filter)}
        className="mt-6 mb-4"
      >
        <TabsList aria-label="Filter permits by status">
          <TabsTrigger value="all" count={permits.length}>
            All
          </TabsTrigger>
          <TabsTrigger value="active" count={count("active")}>
            Active
          </TabsTrigger>
          <TabsTrigger value="exhausted" count={count("exhausted")}>
            Fully dispensed
          </TabsTrigger>
          <TabsTrigger value="expired" count={count("expired")}>
            Expired
          </TabsTrigger>
        </TabsList>
      </Tabs>
      <DataTable
        caption="Issued permits"
        columns={columns}
        rows={rows}
        rowKey={(permit) => permit.id}
        loading={workspace.isPending}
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
