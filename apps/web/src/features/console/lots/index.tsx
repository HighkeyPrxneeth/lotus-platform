import { Package, PackagePlus, ShieldAlert, Timer, Truck } from "lucide-react";
import { useMemo, useState } from "react";
import { Button, DataTable, EmptyState, PageHeader, Stat, type Column } from "@/design";
import { useConsoleSection } from "@/app/console/useConsoleSection";
import { useWorkspace } from "@/lib/api/queries";
import type { Lot, Workspace } from "@/lib/api/types";
import { formatQuantity } from "@/lib/format";
import { expiresSoon, lotState, stockOf, sumUnits, toUnits } from "@/lib/console/supply";
import { FilterInput, matchesLot } from "../supply/FilterInput";
import { ExpiryCell, LotCell, LotStatus } from "../supply/LotCell";
import { LotDetail } from "./LotDetail";
import { RegisterLotSheet } from "./RegisterLotSheet";

const columns = (workspace: Workspace): Column<Lot>[] => [
  {
    id: "name",
    header: "Medicine",
    primary: true,
    sortValue: (lot) => lot.name,
    cell: (lot) => <LotCell lot={lot} />,
  },
  {
    id: "expiry",
    header: "Expiry",
    sortValue: (lot) => lot.expiry,
    cell: (lot) => <ExpiryCell lot={lot} />,
  },
  {
    id: "issued",
    header: "Issued",
    align: "right",
    sortValue: (lot) => BigInt(lot.quantity),
    cell: (lot) => formatQuantity(lot.quantity),
  },
  {
    id: "available",
    header: "Available",
    align: "right",
    sortValue: (lot) => toUnits(stockOf(workspace, lot.id)?.available),
    cell: (lot) => formatQuantity(stockOf(workspace, lot.id)?.available ?? "0"),
  },
  {
    id: "transit",
    header: "In transit",
    align: "right",
    hideOnMobile: true,
    sortValue: (lot) => toUnits(stockOf(workspace, lot.id)?.inTransit),
    cell: (lot) => formatQuantity(stockOf(workspace, lot.id)?.inTransit ?? "0"),
  },
  {
    id: "status",
    header: "Status",
    sortValue: (lot) => lotState(lot),
    cell: (lot) => <LotStatus lot={lot} />,
  },
];

export default function LotsSection() {
  const section = useConsoleSection();
  const { data: workspace, isPending } = useWorkspace();
  const [registering, setRegistering] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const own = useMemo(
    () => workspace?.lots.filter((lot) => lot.manufacturerId === workspace.user.orgId) ?? [],
    [workspace],
  );
  const rows = own.filter((lot) => matchesLot(lot, query));
  const tableColumns = useMemo(() => (workspace ? columns(workspace) : []), [workspace]);
  const issued = sumUnits(own.map((lot) => lot.quantity));
  const inTransit = sumUnits(
    workspace ? own.map((lot) => stockOf(workspace, lot.id)?.inTransit ?? "0") : [],
  );
  const soon = own.filter(expiresSoon).length;
  const recalled = own.filter((lot) => lot.recallId).length;

  const register = (
    <Button leadingIcon={<PackagePlus aria-hidden />} onClick={() => setRegistering(true)}>
      Register lot
    </Button>
  );

  return (
    <>
      <PageHeader
        title={section?.title ?? "Products & lots"}
        description={section?.description}
        actions={workspace && own.length > 0 ? register : undefined}
      />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          loading={isPending}
          label="Lots registered"
          value={own.length}
          hint={`${own.filter((lot) => lotState(lot) === "active").length} active`}
          icon={<Package aria-hidden />}
        />
        <Stat
          loading={isPending}
          label="Units issued"
          value={formatQuantity(issued)}
          hint={`${formatQuantity(inTransit)} in transit`}
          icon={<Truck aria-hidden />}
        />
        <Stat
          loading={isPending}
          label="Expiring soon"
          value={soon}
          hint="Within 90 days"
          tone={soon ? "warning" : "default"}
          icon={<Timer aria-hidden />}
        />
        <Stat
          loading={isPending}
          label="Recalled"
          value={recalled}
          hint={recalled ? "Stock moves only as a return" : "None of your lots"}
          tone={recalled ? "danger" : "default"}
          icon={<ShieldAlert aria-hidden />}
        />
      </div>
      {own.length > 0 && (
        <div className="mb-3">
          <FilterInput value={query} onChange={setQuery} label="Filter by medicine, code or lot" />
        </div>
      )}
      <DataTable
        caption="Registered lots"
        columns={tableColumns.length ? tableColumns : [{ id: "x", header: "", cell: () => null }]}
        rows={rows}
        rowKey={(lot) => lot.id}
        loading={isPending}
        initialSort={{ id: "expiry", direction: "asc" }}
        onRowClick={(lot) => setSelected(lot.id)}
        empty={
          own.length ? (
            <EmptyState title="No lots match" description="Try a different name, code or lot." />
          ) : (
            <EmptyState
              icon={<Package aria-hidden />}
              title="Register your first lot"
              description="A lot needs its product code, lot number, expiry and base units. You can attach the certificate of analysis as you go."
              action={register}
            />
          )
        }
      />
      {workspace && (
        <>
          <RegisterLotSheet
            open={registering}
            onOpenChange={setRegistering}
            workspace={workspace}
            onRegistered={(lot) => setSelected(lot.id)}
          />
          <LotDetail
            workspace={workspace}
            lot={workspace.lots.find((lot) => lot.id === selected) ?? null}
            onClose={() => setSelected(null)}
          />
        </>
      )}
    </>
  );
}
