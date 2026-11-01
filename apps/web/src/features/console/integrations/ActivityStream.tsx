import { Activity } from "lucide-react";
import { Card, CardHeader, EmptyState, Hash, LiveDot, Skeleton } from "@/design";
import { commandLabel } from "@/lib/console/commands";
import { formatRelativeMs } from "@/lib/format";
import { useLedgerActivity, useLedgerStreamState } from "@/lib/ledger";
import { roleName } from "@/lib/roles";

const VISIBLE = 12;

/** Recent committed transactions, as they arrive. Carries no patient data by construction. */
export function ActivityStream() {
  const activity = useLedgerActivity({ poll: true });
  const stream = useLedgerStreamState();
  const items = activity.data?.items.slice(0, VISIBLE) ?? [];

  return (
    <Card>
      <CardHeader
        title="Recent activity"
        description={
          stream === "live" ? (
            <span className="inline-flex items-center gap-1.5">
              <LiveDot state="live" /> Streaming new transactions
            </span>
          ) : (
            "Committed transactions"
          )
        }
      />
      {activity.isPending ? (
        <div className="grid gap-2 px-5 pb-5" aria-busy="true">
          <Skeleton className="h-9" />
          <Skeleton className="h-9" />
        </div>
      ) : items.length ? (
        <ul className="divide-y divide-border border-t border-border">
          {items.map((item) => (
            <li key={item.txId} className="px-5 py-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate font-medium text-fg">
                  {commandLabel(item.command)}
                </span>
                <span className="shrink-0 text-sm text-fg-subtle">{formatRelativeMs(item.at)}</span>
              </div>
              <div className="mt-0.5 flex items-center justify-between gap-3 text-sm text-fg-muted">
                <span className="min-w-0 truncate">
                  {item.orgName ??
                    (item.actorRole === "relay" ? "Anonymous relay" : roleName(item.actorRole))}
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="tabular-nums">Block {item.block}</span>
                  <Hash value={item.txId} label="Transaction id" />
                </span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={<Activity aria-hidden />}
          title="No activity yet"
          description="Committed transactions appear here as they happen."
        />
      )}
    </Card>
  );
}
