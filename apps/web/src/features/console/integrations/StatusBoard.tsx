/**
 * The health board on the Integrations screen (operator, auditor): one row per connected service
 * (ledger, gateway, document storage) with its state and key facts, and an overall verdict on top.
 */
import { CircleCheck, CircleDashed, CircleX } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { Card, Hash, Skeleton, cn } from "@/design";
import type { IntegrationsResponse } from "@/lib/api/types";
import { formatRelativeMs } from "@/lib/format";
import type { LedgerView } from "@/lib/ledger";
import {
  overallHealth,
  serviceRows,
  type ServiceHealth,
  type ServiceRow,
} from "@/lib/console/system-status";

const healthBadges: Record<ServiceHealth, { label: string; icon: ReactNode; className: string }> = {
  up: {
    label: "Operational",
    icon: <CircleCheck aria-hidden />,
    className: "text-success-text",
  },
  down: { label: "Unavailable", icon: <CircleX aria-hidden />, className: "text-danger-text" },
  off: { label: "Not in use", icon: <CircleDashed aria-hidden />, className: "text-fg-subtle" },
};

/** One service: its name and health, a sentence of detail, then any facts such as versions. */
function ServiceItem({ row }: { row: ServiceRow }) {
  const badge = healthBadges[row.health];
  return (
    <li className="px-5 py-3.5">
      <div className="flex items-center justify-between gap-4">
        <h3 className="font-medium text-fg">{row.name}</h3>
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 text-sm font-medium [&_svg]:size-4",
            badge.className,
          )}
        >
          {badge.icon}
          {row.health === "off" ? (row.offLabel ?? badge.label) : badge.label}
        </span>
      </div>
      <p className="mt-0.5 text-fg-muted">{row.detail}</p>
      {row.facts.length > 0 && (
        <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          {row.facts.map((fact) => (
            <div key={fact.label} className="flex min-w-0 justify-between gap-3 sm:justify-start">
              <dt className="shrink-0 text-fg-subtle">{fact.label}</dt>
              <dd className="min-w-0 truncate text-fg tabular-nums">
                {fact.label === "Peer id" ? (
                  <Hash value={fact.value} label="Peer id" />
                ) : (
                  fact.value
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </li>
  );
}

export function StatusBoard({
  status,
  integrations,
}: {
  status: LedgerView | undefined;
  integrations: IntegrationsResponse | undefined;
}) {
  const rows = useMemo(() => serviceRows(status, integrations), [status, integrations]);
  const overall = overallHealth(rows);
  if (!status && !integrations)
    return (
      <Card className="grid gap-3 p-5" aria-busy="true">
        <Skeleton className="h-5 w-56" />
        <Skeleton className="h-12" />
        <Skeleton className="h-12" />
      </Card>
    );
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-border px-5 py-3.5">
        <div
          className={cn(
            "flex items-center gap-2 font-semibold [&_svg]:size-5",
            overall.ok ? "text-success-text" : "text-danger-text",
          )}
        >
          {overall.ok ? <CircleCheck aria-hidden /> : <CircleX aria-hidden />}
          {overall.label}
        </div>
        {status && (
          <span className="text-sm text-fg-subtle">
            Checked {formatRelativeMs(status.checkedAt)}
          </span>
        )}
      </div>
      <ul className="divide-y divide-border">
        {rows.map((row) => (
          <ServiceItem key={row.id} row={row} />
        ))}
      </ul>
    </Card>
  );
}
