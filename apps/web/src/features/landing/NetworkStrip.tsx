// The live status strip on the landing page: which ledger this deployment runs, its block height,
// and how many lots and recalls the public feed holds. It reads only public endpoints.
import type { ReactNode } from "react";
import { LiveDot, Skeleton } from "@/design";
import { usePublicFeed } from "@/lib/api/queries";
import { formatQuantity, formatTimeMs } from "@/lib/format";
import { useLedgerStatus } from "@/lib/ledger";

/** One cell of the strip, with a placeholder bar while its number loads. */
function Metric({
  label,
  children,
  loading,
}: {
  label: string;
  children: ReactNode;
  loading: boolean;
}) {
  return (
    <div className="min-w-0 px-5 py-4">
      <div className="text-xs font-medium text-fg-subtle">{label}</div>
      <div className="mt-1 truncate text-lg font-semibold text-fg tabular-nums">
        {loading ? <Skeleton className="mt-1 h-5 w-16" /> : children}
      </div>
    </div>
  );
}

/** Live public numbers from this deployment: ledger mode, height, registered lots, recalls. */
export function NetworkStrip() {
  const status = useLedgerStatus();
  const feed = usePublicFeed({ refetchInterval: 30_000 });
  // Unreachable only when both sources failed; one working source is enough to show something.
  const offline = status.isError && feed.isError;
  const loading = status.isPending || feed.isPending;

  let dotState: "offline" | "connecting" | "live";
  if (offline) dotState = "offline";
  else if (loading) dotState = "connecting";
  else dotState = "live";

  let ledgerName: string;
  if (!status.data) ledgerName = "Unavailable";
  else if (status.data.mode === "fabric") ledgerName = "Hyperledger Fabric";
  else ledgerName = "Local ledger";

  const networkName =
    status.data?.network ?? feed.data?.network ?? (loading ? "Connecting…" : "No network data");

  return (
    <section aria-labelledby="network-title" className="mx-auto w-full max-w-6xl px-4 sm:px-6">
      <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3">
          <h2 id="network-title" className="flex items-center gap-2 text-sm font-medium text-fg">
            <LiveDot state={dotState} />
            {offline ? "Network unreachable" : "Live network status"}
          </h2>
          <span className="font-mono text-xs text-fg-subtle">
            {networkName}
            {feed.data ? ` · checked ${formatTimeMs(feed.data.checkedAt)}` : ""}
          </span>
        </div>
        {/* A 1px gap over a border-colored background draws hairlines between the cells. */}
        <div className="grid grid-cols-2 gap-px bg-border md:grid-cols-4 [&>*]:bg-surface">
          <Metric label="Ledger" loading={status.isPending}>
            {ledgerName}
          </Metric>
          <Metric label="Block height" loading={status.isPending}>
            {/* `!= null` lets a height of 0 through while catching both null and undefined. */}
            {status.data?.height != null ? (
              formatQuantity(status.data.height)
            ) : (
              <span className="text-fg-subtle">Not reported</span>
            )}
          </Metric>
          <Metric label="Registered lots" loading={feed.isPending}>
            {feed.data ? formatQuantity(feed.data.lots.length) : "Unavailable"}
          </Metric>
          <Metric label="Active recalls" loading={feed.isPending}>
            {feed.data ? formatQuantity(feed.data.recalls.length) : "Unavailable"}
          </Metric>
        </div>
      </div>
    </section>
  );
}
