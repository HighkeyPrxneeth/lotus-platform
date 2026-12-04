// The small ledger status button in the console's top bar. It shows whether the app can reach the
// ledger, which kind of ledger it is (local or Hyperledger Fabric) and the latest block number,
// and opens the activity drawer.
import { LiveDot, Sheet, SheetTrigger, cn, type LiveState } from "@/design";
import { useLedgerStatus, useLedgerStreamState } from "@/lib/ledger";
import { formatQuantity } from "@/lib/format";
import { ActivityDrawer } from "./ActivityDrawer";

/** Display name for the API's ledger mode: "fabric" is the real network, anything else local. */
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

  // The dot: offline when the status request failed, connecting until the first status arrives
  // or while the live stream is reconnecting, live otherwise.
  let state: LiveState = "live";
  if (status.isError) state = "offline";
  else if (!data || stream === "connecting") state = "connecting";

  // The button's spoken name, for example "Fabric ledger, block 42. Open activity".
  let label = "Connecting to the ledger";
  if (status.isError) {
    label = "Ledger unreachable";
  } else if (data) {
    const block = data.height !== null ? `, block ${data.height}` : "";
    label = `${ledgerModeName(data.mode)} ledger${block}. Open activity`;
  }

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
