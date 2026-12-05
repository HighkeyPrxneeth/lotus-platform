/**
 * The safety authority's "Safety signals" table: lots whose verified anonymous reports crossed the
 * review threshold, each with a link to its recall or to draft one.
 */
import { Activity, ShieldPlus } from "lucide-react";
import { Link } from "react-router";
import { Button, DataTable, EmptyState, StatusPill, type Column } from "@/design";
import type { Lot } from "@/lib/api/types";
import { formatQuantity } from "@/lib/format";
import { averageSeverity } from "@/lib/console/recall-records";

const signalColumns: Column<Lot>[] = [
  {
    id: "lot",
    header: "Medicine and lot",
    primary: true,
    sortValue: (lot) => lot.name,
    cell: (lot) => (
      <div className="min-w-0">
        <div className="truncate font-medium text-fg">{lot.name}</div>
        <div className="truncate text-sm font-normal text-fg-subtle">Lot {lot.lotNumber}</div>
      </div>
    ),
  },
  {
    id: "reports",
    header: "Reports",
    align: "right",
    sortValue: (lot) => lot.reportCount,
    cell: (lot) => formatQuantity(lot.reportCount),
  },
  {
    id: "severity",
    header: "Mean severity",
    align: "right",
    sortValue: (lot) => averageSeverity(lot) ?? 0,
    cell: (lot) => `${averageSeverity(lot)?.toFixed(1)} of 5`,
  },
  {
    id: "status",
    header: "Status",
    cell: (lot) =>
      lot.recallId ? (
        <StatusPill tone="danger">Recalled</StatusPill>
      ) : (
        <StatusPill tone="warning">Under review</StatusPill>
      ),
  },
  {
    id: "action",
    header: <span className="sr-only">Action</span>,
    align: "right",
    cell: (lot) =>
      lot.recallId ? (
        <Button asChild size="sm" variant="ghost">
          <Link to={`/console/recalls?id=${encodeURIComponent(lot.recallId)}`}>View recall</Link>
        </Button>
      ) : (
        <Button asChild size="sm" variant="secondary" leadingIcon={<ShieldPlus aria-hidden />}>
          <Link to={`/console/recalls?issue=1&basis=signal&lot=${encodeURIComponent(lot.id)}`}>
            Draft a recall
          </Link>
        </Button>
      ),
  },
];

export function SignalsTable({ lots, loading }: { lots: Lot[]; loading: boolean }) {
  return (
    <DataTable
      caption="Safety signals"
      columns={signalColumns}
      rows={lots}
      rowKey={(lot) => lot.id}
      loading={loading}
      skeletonRows={2}
      initialSort={{ id: "reports", direction: "desc" }}
      empty={
        <EmptyState
          icon={<Activity aria-hidden />}
          title="No lot has crossed the threshold"
          description="When enough patients report on the same lot, it appears here for review. Each patient can report once per lot."
        />
      }
    />
  );
}
