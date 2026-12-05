/**
 * "Products & lots" for manufacturers: every lot this organization registered, with its stock,
 * expiry and recall status. "Register lot" creates a new lot on the ledger; selecting a row opens
 * the lot's details.
 */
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

/** The "Registered lots" table. Stock columns show this organization's own stock of each lot. */
const lotColumns = (workspace: Workspace): Column<Lot>[] => [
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
  const [selectedLotId, setSelectedLotId] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  // Only the lots this organization registered itself.
  const ownLots = useMemo(
    () => workspace?.lots.filter((lot) => lot.manufacturerId === workspace.user.orgId) ?? [],
    [workspace],
  );
  const shownLots = ownLots.filter((lot) => matchesLot(lot, query));
  const tableColumns = useMemo(() => (workspace ? lotColumns(workspace) : []), [workspace]);

  const registerButton = (
    <Button leadingIcon={<PackagePlus aria-hidden />} onClick={() => setRegistering(true)}>
      Register lot
    </Button>
  );

  return (
    <>
      <PageHeader
        title={section?.title ?? "Products & lots"}
        description={section?.description}
        actions={workspace && ownLots.length > 0 ? registerButton : undefined}
      />
      <LotStats workspace={workspace} ownLots={ownLots} loading={isPending} />
      {ownLots.length > 0 && (
        <div className="mb-3">
          <FilterInput value={query} onChange={setQuery} label="Filter by medicine, code or lot" />
        </div>
      )}
      <DataTable
        caption="Registered lots"
        // The table needs at least one column, even while the workspace is still loading.
        columns={tableColumns.length ? tableColumns : [{ id: "x", header: "", cell: () => null }]}
        rows={shownLots}
        rowKey={(lot) => lot.id}
        loading={isPending}
        initialSort={{ id: "expiry", direction: "asc" }}
        onRowClick={(lot) => setSelectedLotId(lot.id)}
        empty={
          ownLots.length ? (
            <EmptyState title="No lots match" description="Try a different name, code or lot." />
          ) : (
            <EmptyState
              icon={<Package aria-hidden />}
              title="Register your first lot"
              description="A lot needs its product code, lot number, expiry and base units. You can attach the certificate of analysis as you go."
              action={registerButton}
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
            onRegistered={(lot) => setSelectedLotId(lot.id)}
          />
          <LotDetail
            workspace={workspace}
            lot={workspace.lots.find((lot) => lot.id === selectedLotId) ?? null}
            onClose={() => setSelectedLotId(null)}
          />
        </>
      )}
    </>
  );
}

/** The four counts across the top of the page, over this organization's own lots. */
function LotStats({
  workspace,
  ownLots,
  loading,
}: {
  workspace: Workspace | undefined;
  ownLots: Lot[];
  loading: boolean;
}) {
  const activeCount = ownLots.filter((lot) => lotState(lot) === "active").length;
  const issued = sumUnits(ownLots.map((lot) => lot.quantity));
  const inTransit = sumUnits(
    workspace ? ownLots.map((lot) => stockOf(workspace, lot.id)?.inTransit ?? "0") : [],
  );
  const expiringSoon = ownLots.filter(expiresSoon).length;
  const recalledCount = ownLots.filter((lot) => lot.recallId).length;
  return (
    <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat
        loading={loading}
        label="Lots registered"
        value={ownLots.length}
        hint={`${activeCount} active`}
        icon={<Package aria-hidden />}
      />
      <Stat
        loading={loading}
        label="Units issued"
        value={formatQuantity(issued)}
        hint={`${formatQuantity(inTransit)} in transit`}
        icon={<Truck aria-hidden />}
      />
      <Stat
        loading={loading}
        label="Expiring soon"
        value={expiringSoon}
        hint="Within 90 days"
        tone={expiringSoon ? "warning" : "default"}
        icon={<Timer aria-hidden />}
      />
      <Stat
        loading={loading}
        label="Recalled"
        value={recalledCount}
        hint={recalledCount ? "Stock moves only as a return" : "None of your lots"}
        tone={recalledCount ? "danger" : "default"}
        icon={<ShieldAlert aria-hidden />}
      />
    </div>
  );
}
