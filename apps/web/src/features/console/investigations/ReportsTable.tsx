/** The safety authority's "Report inbox" table of anonymous side-effect reports, newest first. */
import { FileLock2 } from "lucide-react";
import { useMemo } from "react";
import { Button, DataTable, EmptyState, Hash, type Column } from "@/design";
import type { Lot, Report } from "@/lib/api/types";
import { formatDate } from "@/lib/format";
import { SeverityMeter } from "../shared/SeverityMeter";

export function ReportsTable({
  reports,
  lots,
  loading,
  onOpen,
}: {
  reports: Report[];
  lots: Lot[];
  loading: boolean;
  onOpen: (report: Report) => void;
}) {
  const columns = useMemo<Column<Report>[]>(() => {
    const lotOf = (report: Report) => lots.find((lot) => lot.id === report.lotId);
    return [
      {
        id: "lot",
        header: "Medicine and lot",
        primary: true,
        sortValue: (report) => lotOf(report)?.name ?? "",
        cell: (report) => (
          <div className="min-w-0">
            <div className="truncate font-medium text-fg">
              {lotOf(report)?.name ?? "Unknown lot"}
            </div>
            <div className="truncate text-sm font-normal text-fg-subtle">
              Lot {lotOf(report)?.lotNumber ?? "unknown"}
            </div>
          </div>
        ),
      },
      {
        id: "severity",
        header: "Severity",
        sortValue: (report) => report.severity,
        cell: (report) => <SeverityMeter severity={report.severity} />,
      },
      {
        id: "received",
        header: "Received",
        sortValue: (report) => report.at,
        cell: (report) => formatDate(report.at),
      },
      {
        id: "id",
        header: "Report id",
        hideOnMobile: true,
        cell: (report) => <Hash value={report.id} label="Report id" />,
      },
      {
        id: "action",
        header: <span className="sr-only">Action</span>,
        align: "right",
        cell: (report) => (
          <Button size="sm" variant="secondary" onClick={() => onOpen(report)}>
            Read narrative
          </Button>
        ),
      },
    ];
  }, [lots, onOpen]);

  return (
    <DataTable
      caption="Anonymous side-effect reports"
      columns={columns}
      rows={reports}
      rowKey={(report) => report.id}
      loading={loading}
      initialSort={{ id: "received", direction: "desc" }}
      empty={
        <EmptyState
          icon={<FileLock2 aria-hidden />}
          title="No reports yet"
          description="Patients who received a lot can report a side effect anonymously from their app. Reports arrive here encrypted."
        />
      }
    />
  );
}
