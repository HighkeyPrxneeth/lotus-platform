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
    const lot = (report: Report) => lots.find((l) => l.id === report.lotId);
    return [
      {
        id: "lot",
        header: "Medicine and lot",
        primary: true,
        sortValue: (r) => lot(r)?.name ?? "",
        cell: (r) => (
          <div className="min-w-0">
            <div className="truncate font-medium text-fg">{lot(r)?.name ?? "Unknown lot"}</div>
            <div className="truncate text-sm font-normal text-fg-subtle">
              Lot {lot(r)?.lotNumber ?? "unknown"}
            </div>
          </div>
        ),
      },
      {
        id: "severity",
        header: "Severity",
        sortValue: (r) => r.severity,
        cell: (r) => <SeverityMeter severity={r.severity} />,
      },
      { id: "received", header: "Received", sortValue: (r) => r.at, cell: (r) => formatDate(r.at) },
      {
        id: "id",
        header: "Report id",
        hideOnMobile: true,
        cell: (r) => <Hash value={r.id} label="Report id" />,
      },
      {
        id: "action",
        header: <span className="sr-only">Action</span>,
        align: "right",
        cell: (r) => (
          <Button size="sm" variant="secondary" onClick={() => onOpen(r)}>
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
