// Ledger observability: status, recent activity and a live stream.
//
// The /api/ledger/* routes are optional. On the first 404 the client remembers that for the rest
// of the page's life and derives a minimal status from /api/session instead (mode and network, no
// block height), so the indicator shows the mode without a height rather than failing.
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { isApiError } from "@/lib/api/client";
import { getLedgerActivity, getLedgerStatus, getSession } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/queries";
import type { LedgerActivityItem, LedgerStatus } from "@/lib/api/types";

export interface LedgerView extends LedgerStatus {
  /** "ledger" when the API reports status itself, "session" when derived from /api/session. */
  source: "ledger" | "session";
}

/** Set once the API has answered 404 for a ledger route; it stays set until the page reloads. */
let ledgerRoutesMissing = false;

const isMissingRoute = (error: unknown) => isApiError(error) && error.status === 404;

/** The ledger's own status report, or a minimal one built from the session when it has none. */
async function fetchStatus(): Promise<LedgerView> {
  if (!ledgerRoutesMissing) {
    try {
      return { ...(await getLedgerStatus()), source: "ledger" };
    } catch (error) {
      if (!isMissingRoute(error)) throw error;
      ledgerRoutesMissing = true;
    }
  }
  const session = await getSession();
  return {
    mode: session.ledger,
    network: session.network,
    height: null,
    peers: [],
    checkedAt: Date.now(),
    source: "session",
  };
}

/** Ledger status for the top bar, rechecked every 15 seconds (30 when built from the session). */
/** Display name for the API's ledger mode: "fabric" is the real network, anything else local. */
export function ledgerModeName(mode: string | undefined) {
  return mode === "fabric" ? "Fabric" : "Local";
}

export function useLedgerStatus() {
  return useQuery({
    queryKey: queryKeys.ledgerStatus,
    queryFn: fetchStatus,
    refetchInterval: (query) => (query.state.data?.source === "session" ? 30_000 : 15_000),
    staleTime: 5_000,
    retry: 1,
  });
}

interface ActivityView {
  items: LedgerActivityItem[];
  /** False when the API cannot report activity; the drawer then explains instead of listing. */
  supported: boolean;
}

/** Recent ledger transactions, for the activity drawer. With `poll`, rechecked every 10 seconds. */
export function useLedgerActivity(options: { poll?: boolean } = {}) {
  const status = useLedgerStatus();
  const supported = status.data?.source === "ledger";
  return useQuery<ActivityView>({
    queryKey: queryKeys.ledgerActivity,
    queryFn: async () => {
      if (ledgerRoutesMissing) return { items: [], supported: false };
      try {
        return { items: (await getLedgerActivity(50)).items, supported: true };
      } catch (error) {
        if (!isMissingRoute(error)) throw error;
        return { items: [], supported: false };
      }
    },
    enabled: status.isSuccess,
    refetchInterval: options.poll && supported ? 10_000 : false,
    placeholderData: { items: [], supported },
  });
}

/** "idle" when this ledger has no stream; "unavailable" when it has one that cannot be reached. */
type StreamState = "idle" | "connecting" | "live" | "unavailable";

const StreamContext = createContext<StreamState>("idle");

/** The live stream's connection state, for the "live" dot. */
export const useLedgerStreamState = () => useContext(StreamContext);

/** The most activity items kept in memory. */
const MAX_ITEMS = 100;
/** How long to wait before reconnecting a stream the browser gave up on. */
const RECONNECT_MS = 30_000;

/**
 * Puts a newly committed transaction at the top of the cached activity list (replacing an older
 * copy of it), raises the cached block height to match, and reloads the workspace.
 */
function addActivity(client: QueryClient, item: LedgerActivityItem) {
  client.setQueryData<ActivityView>(queryKeys.ledgerActivity, (current) => ({
    supported: true,
    items: [
      item,
      ...(current?.items ?? []).filter((existing) => existing.txId !== item.txId),
    ].slice(0, MAX_ITEMS),
  }));
  client.setQueryData<LedgerView>(queryKeys.ledgerStatus, (current) =>
    current ? { ...current, height: Math.max(current.height ?? 0, item.block) } : current,
  );
  // Another organization's commit can change this one's view: a shipment arriving, a recall.
  client.invalidateQueries({ queryKey: queryKeys.workspace });
}

/**
 * Opens one SSE connection to /api/ledger/stream for the subtree and merges events into the
 * status and activity query caches. Mount it once per shell.
 *
 * SSE (server-sent events) is one long-lived HTTP response that the server keeps writing named
 * events into. The browser's EventSource reconnects by itself after short drops; when it gives up
 * (the connection is CLOSED), this provider tries again after RECONNECT_MS.
 */
export function LedgerStreamProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const status = useLedgerStatus();
  const supported = status.data?.source === "ledger";
  const [state, setState] = useState<StreamState>("idle");

  useEffect(() => {
    if (!supported || typeof EventSource === "undefined") {
      setState(supported ? "unavailable" : "idle");
      return;
    }
    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;

    const connect = () => {
      setState("connecting");
      source = new EventSource("/api/ledger/stream");
      source.onopen = () => setState("live");
      source.addEventListener("activity", (event) => {
        const item = parse<LedgerActivityItem>((event as MessageEvent<string>).data);
        if (item) addActivity(client, item);
      });
      source.addEventListener("status", (event) => {
        const next = parse<LedgerStatus>((event as MessageEvent<string>).data);
        if (next)
          client.setQueryData<LedgerView>(queryKeys.ledgerStatus, { ...next, source: "ledger" });
      });
      source.onerror = () => {
        // Still open means the browser is already reconnecting on its own.
        if (source?.readyState !== EventSource.CLOSED) {
          setState("connecting");
          return;
        }
        setState("unavailable");
        if (!disposed) retry = setTimeout(connect, RECONNECT_MS);
      };
    };

    connect();
    return () => {
      disposed = true;
      clearTimeout(retry);
      source?.close();
    };
  }, [supported, client]);

  return <StreamContext.Provider value={state}>{children}</StreamContext.Provider>;
}

/** The JSON in an event's data, or null when it does not parse. */
function parse<T>(data: string): T | null {
  try {
    return JSON.parse(data) as T;
  } catch {
    return null;
  }
}
