/**
 * The auditor's Overview panel: the newest entries in the audit journal, with a link to all of it.
 */
import { Link } from "react-router";
import { Button, Card, CardHeader, Hash, Skeleton } from "@/design";
import { useAudit } from "@/lib/api/queries";
import type { AuditRow } from "@/lib/api/types";
import { commandLabel } from "@/lib/console/commands";
import { formatDateTimeMs } from "@/lib/format";

/** How many journal entries the panel shows. */
const RECENT_COUNT = 5;

export function AuditorPanel() {
  const audit = useAudit();
  const rows = audit.data?.rows.slice(0, RECENT_COUNT) ?? [];
  return (
    <Card className="mt-4">
      <CardHeader
        title="Latest committed operations"
        description="The newest entries in the audit journal."
        actions={
          <Button asChild size="sm" variant="secondary">
            <Link to="/console/audit">Open journal</Link>
          </Button>
        }
      />
      <RecentOperations loading={audit.isPending} rows={rows} />
    </Card>
  );
}

/** Loading placeholders, the list of operations, or a note that there are none yet. */
function RecentOperations({ loading, rows }: { loading: boolean; rows: AuditRow[] }) {
  if (loading) {
    return (
      <div className="grid gap-2 px-5 pb-5" aria-busy="true">
        <Skeleton className="h-8" />
        <Skeleton className="h-8" />
      </div>
    );
  }
  if (!rows.length) {
    return (
      <p className="border-t border-border px-5 py-3 text-fg-muted">
        Nothing has been committed yet.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-border border-t border-border">
      {rows.map((row) => (
        <li
          key={row.seq}
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 px-5 py-2.5"
        >
          <span className="font-medium text-fg">{commandLabel(row.command)}</span>
          <span className="flex items-center gap-3 text-sm text-fg-subtle">
            <Hash value={row.requestId} label="Transaction request id" />
            {formatDateTimeMs(row.at * 1000)}
          </span>
        </li>
      ))}
    </ul>
  );
}
