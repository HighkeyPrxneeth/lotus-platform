// Recall checking for the open vault. It downloads the public feed (the list of lots, recalls and
// dispense records that anyone can read) and works out on this device which records are the
// patient's own, so nothing about the patient is ever sent to ask "am I affected?".
import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { queryKeys, usePublicFeed } from "@/lib/api/queries";
import type { PublicFeed, PublicRecall } from "@/lib/api/types";
import { t, type Language } from "@/lib/i18n";
import {
  affectedRecalls,
  discover,
  matching,
  medicines,
  publicNotices,
  type AffectedRecall,
  type MatchedLeaf,
  type Medicine,
} from "@/lib/patient/recalls";
import { cacheFeed, cachedFeed } from "@/lib/patient/vault";
import { useVault, useWallet } from "./vault-context";

const POLL_MS = 30_000;
/** Only while one of this patient's own fills waits to be sealed, which takes seconds. */
const SEALING_POLL_MS = 3_000;

/**
 * - checking: the first download is still running and there is nothing to show yet.
 * - fresh: the latest download worked.
 * - stale: the latest download failed, so an older copy of the feed is shown.
 * - none: the download failed and there is no older copy either.
 */
type CheckState = "checking" | "fresh" | "stale" | "none";

interface RecallCheck {
  feed: PublicFeed | null;
  state: CheckState;
  checking: boolean;
  /** When the feed on screen was issued, in milliseconds. */
  checkedAt: number | null;
  refresh: () => Promise<PublicFeed | null>;
  /**
   * This patient's own fills (dispense records), found in the feed by recomputing the patient's
   * commitments: the opaque values a pharmacy records instead of a name.
   */
  myFills: MatchedLeaf[];
  affected: AffectedRecall[];
  medicines: Medicine[];
  /** Recalls still waiting for this patient's response. */
  unanswered: AffectedRecall[];
  /** Published recalls that match nothing in this vault. */
  notices: PublicRecall[];
}

const RecallContext = createContext<RecallCheck | null>(null);

function checkStateOf(isError: boolean, hasFeed: boolean, isPending: boolean): CheckState {
  if (isError) return hasFeed ? "stale" : "none";
  if (isPending) return "checking";
  return "fresh";
}

/** Polls the public feed while unlocked and matches it locally. Nothing patient-specific is sent. */
export function RecallProvider({ children }: { children: ReactNode }) {
  const wallet = useWallet();
  const { update, language } = useVault();
  const queryClient = useQueryClient();
  const { data, isError, isFetching, isPending, refetch } = usePublicFeed({
    refetchInterval: POLL_MS,
  });
  const [offlineFeed, setOfflineFeed] = useState<PublicFeed | null>(null);

  // Every good download is also saved on the device, for the next time the network is down.
  useEffect(() => {
    if (data) cacheFeed(data).catch(() => undefined);
  }, [data]);
  useEffect(() => {
    if (isError && !data)
      cachedFeed()
        .then((feed) => setOfflineFeed(feed ?? null))
        .catch(() => undefined);
  }, [data, isError]);

  const feed = data ?? offlineFeed;

  // Fills made before a stale backup was restored reappear here, and move the next index on.
  useEffect(() => {
    if (feed) void update((current) => discover(current, feed)).catch(() => undefined);
  }, [feed, update]);

  const myFills = useMemo(() => (feed ? matching(wallet, feed) : []), [feed, wallet]);
  const affected = useMemo(() => (feed ? affectedRecalls(myFills, feed) : []), [feed, myFills]);
  const medicineList = useMemo(
    () => (feed ? medicines(wallet, myFills, feed) : []),
    [feed, myFills, wallet],
  );
  const unanswered = useMemo(
    () => affected.filter(({ recall }) => !wallet.acknowledged[recall.id]),
    [affected, wallet.acknowledged],
  );

  const notices = useMemo(() => (feed ? publicNotices(feed, affected) : []), [affected, feed]);

  useRecallNotification(affected, language);

  // Resolves with the newest feed there is: the fresh download, or after a failed one, the last
  // good copy the query cache still holds.
  const refresh = useCallback(async () => {
    const result = await refetch();
    return result.data ?? queryClient.getQueryData<PublicFeed>(queryKeys.publicFeed) ?? null;
  }, [queryClient, refetch]);

  // A fill is "sealed" once the server has added it to the lot's Merkle tree (a tree of hashes that
  // proofs are checked against) and given it a leaf position, `leafIndex`. Until then no proof can
  // use it, so the feed is checked every few seconds instead of every 30.
  const sealing = myFills.some((record) => record.leafIndex === undefined);
  useEffect(() => {
    if (!sealing) return;
    const timer = setInterval(() => void refetch(), SEALING_POLL_MS);
    return () => clearInterval(timer);
  }, [refetch, sealing]);

  const value = useMemo<RecallCheck>(
    () => ({
      feed,
      state: checkStateOf(isError, Boolean(feed), isPending),
      checking: isFetching,
      checkedAt: feed?.checkedAt ?? null,
      refresh,
      myFills,
      affected,
      medicines: medicineList,
      unanswered,
      notices,
    }),
    [
      affected,
      feed,
      isError,
      isFetching,
      isPending,
      medicineList,
      myFills,
      notices,
      refresh,
      unanswered,
    ],
  );

  return <RecallContext.Provider value={value}>{children}</RecallContext.Provider>;
}

/**
 * The notification is deliberately generic: it can appear on a lock screen, so it never says that
 * a recall happened or names a medicine. Announced recalls are remembered in the vault.
 */
function useRecallNotification(affected: AffectedRecall[], language: Language) {
  const wallet = useWallet();
  const { update } = useVault();
  useEffect(() => {
    if (!wallet.notifications || globalThis.Notification?.permission !== "granted") return;
    const newRecallIds = affected
      .map(({ recall }) => recall.id)
      .filter((id) => !wallet.notified.includes(id));
    if (!newRecallIds.length) return;
    const title = t("notificationTitle", language);
    const options = { body: t("notificationBody", language), tag: "lotus-update" };
    // When a service worker runs the page, the notification goes through it: some mobile browsers
    // allow notifications only from there.
    if (navigator.serviceWorker?.controller) {
      navigator.serviceWorker.ready
        .then((registration) => registration.showNotification(title, options))
        .catch(() => undefined);
    } else {
      new Notification(title, options);
    }
    void update((current) => ({
      ...current,
      notified: [...current.notified, ...newRecallIds],
    })).catch(() => undefined);
  }, [affected, language, update, wallet.notifications, wallet.notified]);
}

export function useRecallCheck() {
  const value = useContext(RecallContext);
  if (!value) throw new Error("useRecallCheck must be used inside RecallProvider.");
  return value;
}
