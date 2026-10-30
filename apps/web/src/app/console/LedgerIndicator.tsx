import { LiveDot, Sheet, SheetTrigger, cn, type LiveState } from "@/design";
import { useLedgerStatus, useLedgerStreamState } from "@/lib/ledger";
import { formatQuantity } from "@/lib/format";
import { ActivityDrawer } from "./ActivityDrawer";

export function ledgerModeName(mode: string | undefined) {
  return mode === "fabric" ? "Fabric" : "Local";
}

/**
 * Top-bar ledger status: a dot (live / connecting / offline), the mode and the block height.
 * Opens the activity drawer.
 */
export function LedgerIndicator({ className }: { className?: string }) {
  const status = useLedgerStatus();
  const stream = useLedgerStreamState();
  const data = status.data;
  const state: LiveState = status.isError
    ? "offline"
    : !data
      ? "connecting"
      : stream === "connecting"
        ? "connecting"
        : "live";
  const label = status.isError
    ? "Ledger unreachable"
    : data
      ? `${ledgerModeName(data.mode)} ledger${data.height !== null ? `, block ${data.height}` : ""}. Open activity`
      : "Connecting to the ledger";

  return (
    <Sheet>
      <SheetTrigger
        aria-label={label}
        className={cn(
          "inline-flex h-8 items-center gap-2 rounded-md border border-border bg-surface px-2.5 text-sm shadow-xs",
          "transition-colors duration-150 hover:border-border-strong hover:bg-surface-2",
          className,
        )}
      >
        <LiveDot state={state} />
        <span className="font-medium text-fg">
          {status.isError ? "Offline" : ledgerModeName(data?.mode)}
        </span>
        {data?.height !== null && data?.height !== undefined && (
          <span className="hidden font-mono text-xs text-fg-muted tabular-nums sm:inline">
            #{formatQuantity(data.height)}
          </span>
        )}
      </SheetTrigger>
      <ActivityDrawer />
    </Sheet>
  );
}
