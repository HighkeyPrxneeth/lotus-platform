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
import { t } from "@/lib/i18n";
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

export type CheckState = "checking" | "fresh" | "stale" | "none";

interface RecallCheck {
  feed: PublicFeed | null;
  state: CheckState;
  checking: boolean;
  /** When the feed on screen was issued, in milliseconds. */
  checkedAt: number | null;
  refresh: () => Promise<PublicFeed | null>;
  mine: MatchedLeaf[];
  affected: AffectedRecall[];
  medicines: Medicine[];
  /** Recalls still waiting for this patient's response. */
  unanswered: AffectedRecall[];
  /** Published recalls that match nothing in this vault. */
  notices: PublicRecall[];
}

const RecallContext = createContext<RecallCheck | null>(null);

/** Polls the public feed while unlocked and matches it locally. Nothing patient-specific is sent. */
export function RecallProvider({ children }: { children: ReactNode }) {
  const wallet = useWallet();
  const { update, language } = useVault();
  const client = useQueryClient();
  const query = usePublicFeed({ refetchInterval: POLL_MS });
  const [saved, setSaved] = useState<PublicFeed | null>(null);

  const { data, isError, isFetching, isPending, refetch } = query;
  useEffect(() => {
    if (data) cacheFeed(data).catch(() => undefined);
  }, [data]);
  useEffect(() => {
    if (isError && !data)
      cachedFeed()
        .then((feed) => setSaved(feed ?? null))
        .catch(() => undefined);
  }, [data, isError]);

  const feed = data ?? saved;

  // Fills made before a stale backup was restored reappear here, and move the next index on.
  useEffect(() => {
    if (feed) void update((current) => discover(current, feed)).catch(() => undefined);
  }, [feed, update]);

  const mine = useMemo(() => (feed ? matching(wallet, feed) : []), [feed, wallet]);
  const affected = useMemo(() => (feed ? affectedRecalls(mine, feed) : []), [feed, mine]);
  const list = useMemo(() => (feed ? medicines(wallet, mine, feed) : []), [feed, mine, wallet]);
  const unanswered = useMemo(
    () => affected.filter(({ recall }) => !wallet.acknowledged[recall.id]),
    [affected, wallet.acknowledged],
  );

  const notices = useMemo(() => (feed ? publicNotices(feed, affected) : []), [affected, feed]);

  useRecallNotification(affected, language);

  const refresh = useCallback(async () => {
    const result = await refetch();
    return result.data ?? client.getQueryData<PublicFeed>(queryKeys.publicFeed) ?? null;
  }, [client, refetch]);

  const sealing = mine.some((record) => record.leafIndex === undefined);
  useEffect(() => {
    if (!sealing) return;
    const timer = setInterval(() => void refetch(), SEALING_POLL_MS);
    return () => clearInterval(timer);
  }, [refetch, sealing]);

  const value = useMemo<RecallCheck>(() => {
    const state: CheckState = isError
      ? feed
        ? "stale"
        : "none"
      : isPending
        ? "checking"
        : "fresh";
    return {
      feed,
      state,
      checking: isFetching,
      checkedAt: feed?.checkedAt ?? null,
      refresh,
      mine,
      affected,
      medicines: list,
      unanswered,
      notices,
    };
  }, [affected, feed, isError, isFetching, isPending, list, mine, notices, refresh, unanswered]);

  return <RecallContext.Provider value={value}>{children}</RecallContext.Provider>;
}

/**
 * The notification is deliberately generic: it can appear on a lock screen, so it never says that
 * a recall happened or names a medicine. Announced recalls are remembered in the vault.
 */
function useRecallNotification(affected: AffectedRecall[], language: "en" | "hi" | "kn" | "te") {
  const wallet = useWallet();
  const { update } = useVault();
  useEffect(() => {
    if (!wallet.notifications || globalThis.Notification?.permission !== "granted") return;
    const fresh = affected
      .map(({ recall }) => recall.id)
      .filter((id) => !wallet.notified.includes(id));
    if (!fresh.length) return;
    const title = t("notificationTitle", language);
    const options = { body: t("notificationBody", language), tag: "lotus-update" };
    if (navigator.serviceWorker?.controller)
      navigator.serviceWorker.ready
        .then((registration) => registration.showNotification(title, options))
        .catch(() => undefined);
    else new Notification(title, options);
    void update((current) => ({ ...current, notified: [...current.notified, ...fresh] })).catch(
      () => undefined,
    );
  }, [affected, language, update, wallet.notifications, wallet.notified]);
}

export function useRecallCheck() {
  const value = useContext(RecallContext);
  if (!value) throw new Error("useRecallCheck must be used inside RecallProvider.");
  return value;
}
