// The side panel opened from the ledger status button: a short summary of the ledger (mode,
// network, block height, peers) and a live list of recent ledger transactions.
import { Activity, Radio } from "lucide-react";
import type { ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EmptyState, Hash, LiveDot, SheetContent, Skeleton, StatusPill } from "@/design";
import type { LedgerActivityItem } from "@/lib/api/types";
import { commandLabel } from "@/lib/console/commands";
import { formatQuantity, formatRelativeMs } from "@/lib/format";
import {
  useLedgerActivity,
  useLedgerStatus,
  useLedgerStreamState,
  type LedgerView,
} from "@/lib/ledger";
import { roleName } from "@/lib/roles";
import { ledgerModeName } from "./LedgerIndicator";

/**
 * Label and value rows describing the ledger. Channel, chaincode (the smart contract) and peers
 * appear only when the API reports them, as a Hyperledger Fabric network does.
 */
function StatusSummary({ status }: { status: LedgerView }) {
  const peersUp = status.peers.filter((peer) => peer.status === "up").length;
  const rows: [string, ReactNode][] = [
    ["Mode", ledgerModeName(status.mode)],
    ["Network", <span className="font-mono text-sm">{status.network}</span>],
    ["Block height", status.height === null ? "Not reported" : formatQuantity(status.height)],
  ];
  if (status.channel)
    rows.push(["Channel", <span className="font-mono text-sm">{status.channel}</span>]);
  if (status.chaincode)
    rows.push(["Chaincode", <span className="font-mono text-sm">{status.chaincode}</span>]);
  if (status.peers.length) rows.push(["Peers", `${peersUp} of ${status.peers.length} up`]);
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 border-b border-border px-4 py-4 text-base">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-fg-subtle">{label}</dt>
          <dd className="min-w-0 truncate text-right text-fg tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The line under the drawer's title: how the list stays up to date. */
function freshnessNote(stream: ReturnType<typeof useLedgerStreamState>, supported: boolean) {
  if (stream === "live")
    return (
      <span className="inline-flex items-center gap-1.5">
        <LiveDot state="live" /> Streaming new transactions
      </span>
    );
  if (supported) return "Refreshing every few seconds";
  return "Status from the current session";
}

/**
 * The lower part of the drawer, first match wins: a note when the API publishes no transaction
 * feed, placeholders while loading, an empty message, or the list itself.
 */
function ActivityBody({
  supported,
  statusLoaded,
  loading,
  items,
  reduceMotion,
}: {
  supported: boolean;
  statusLoaded: boolean;
  loading: boolean;
  items: LedgerActivityItem[];
  reduceMotion: boolean | null;
}) {
  if (!supported && statusLoaded)
    return (
      <EmptyState
        icon={<Radio aria-hidden />}
        title="Activity isn’t reported by this service"
        description="The ledger is working; this API just doesn’t publish a transaction feed. Committed operations still appear in each workspace."
      />
    );
  if (loading)
    return (
      <div className="grid gap-3 p-4">
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} className="h-12" />
        ))}
      </div>
    );
  if (items.length === 0)
    return (
      <EmptyState
        icon={<Activity aria-hidden />}
        title="No transactions yet"
        description="Committed operations will stream in here as organizations work."
      />
    );
  return <ActivityList items={items} reduceMotion={reduceMotion} />;
}

/**
 * The transactions, newest first. New rows slide in (unless the person asked their system for
 * reduced motion), and aria-live makes screen readers announce each addition.
 */
function ActivityList({
  items,
  reduceMotion,
}: {
  items: LedgerActivityItem[];
  reduceMotion: boolean | null;
}) {
  return (
    <ol className="divide-y divide-border" aria-live="polite" aria-relevant="additions">
      {/* initial={false}: rows already listed when the drawer opens appear without animating. */}
      <AnimatePresence initial={false}>
        {items.map((item) => (
          <motion.li
            key={item.txId}
            layout={!reduceMotion}
            initial={reduceMotion ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 px-4 py-3"
          >
            <span className="truncate text-base font-medium text-fg">
              {commandLabel(item.command)}
            </span>
            <span className="text-right text-sm text-fg-subtle tabular-nums">
              {formatRelativeMs(item.at)}
            </span>
            <span className="flex min-w-0 items-center gap-2 text-sm text-fg-muted">
              <span className="truncate">{item.orgName ?? roleName(item.actorRole)}</span>
              <span aria-hidden>·</span>
              <Hash value={item.txId} label="Transaction" head={8} tail={4} />
            </span>
            <span className="flex items-center justify-end gap-2">
              <span className="font-mono text-xs text-fg-subtle tabular-nums">
                #{formatQuantity(item.block)}
              </span>
              {item.status === "rejected" && <StatusPill tone="danger">Rejected</StatusPill>}
            </span>
          </motion.li>
        ))}
      </AnimatePresence>
    </ol>
  );
}

/** Streaming list of committed ledger transactions. Contains no patient data by design. */
export function ActivityDrawer() {
  const status = useLedgerStatus();
  const activity = useLedgerActivity({ poll: true });
  const stream = useLedgerStreamState();
  const reduceMotion = useReducedMotion();
  const items = activity.data?.items ?? [];
  const supported = activity.data?.supported ?? false;

  return (
    <SheetContent title="Ledger activity" description={freshnessNote(stream, supported)}>
      {status.data ? (
        <StatusSummary status={status.data} />
      ) : (
        <div className="grid gap-2 border-b border-border p-4">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-4 w-3/5" />
        </div>
      )}
      <ActivityBody
        supported={supported}
        statusLoaded={status.isSuccess}
        loading={activity.isLoading}
        items={items}
        reduceMotion={reduceMotion}
      />
    </SheetContent>
  );
}
