// Recall notices as the regulator published them, for everyone. Shown on the Alerts tab and, in
// short form, on the locked screen (Home only links to Alerts). Text is translated.
import { useEffect, useState } from "react";
import { StatusPill } from "@/design";
import { usePublicFeed } from "@/lib/api/queries";
import type { PublicFeed, PublicLot, PublicRecall } from "@/lib/api/types";
import { dateIn } from "@/lib/i18n";
import { publicNotices } from "@/lib/patient/recalls";
import { cachedFeed } from "@/lib/patient/vault";
import { useT, useVault } from "../vault-context";
import { recallClasses } from "./RecallCard";

const LOCKED_NOTICE_COUNT = 3;

/**
 * Recalls as the regulator published them, separate from anything matched on this device. They
 * come from the broadcast feed, so showing them reveals nothing about this patient.
 */
export function PublicNotices({
  recalls,
  lots,
  brief = false,
  more = 0,
}: {
  recalls: PublicRecall[];
  lots: PublicLot[];
  brief?: boolean;
  /** Notices left out of a short list. */
  more?: number;
}) {
  const t = useT();
  const { language } = useVault();
  if (!recalls.length) return null;
  return (
    <section className="mt-7" data-testid="public-notices">
      <h2 className="text-lg font-semibold tracking-tight text-fg">{t("noticesTitle")}</h2>
      <p className="mt-1 text-base text-fg-muted">{t("noticesBody")}</p>
      <ul className="mt-3 grid gap-2">
        {recalls.map((recall) => {
          const lot = lots.find(({ id }) => id === recall.lotId);
          return (
            <li key={recall.id} className="rounded-lg border border-border bg-surface p-3">
              <StatusPill tone="neutral">{t(recallClasses[recall.classification])}</StatusPill>
              <div className="mt-1.5 text-base font-medium text-fg">
                {lot?.name ?? t("medicine")}
              </div>
              <div className="text-sm text-fg-muted">
                {t("lotLabel", { lot: lot?.lotNumber ?? "" })} · {dateIn(recall.issuedAt, language)}
              </div>
              {!brief && (
                <>
                  <p className="mt-2 text-base text-fg">{recall.reason}</p>
                  <p className="mt-1 text-base whitespace-pre-line text-fg-muted">
                    {recall.instructions}
                  </p>
                </>
              )}
            </li>
          );
        })}
      </ul>
      {more > 0 && (
        <p className="mt-2 text-sm text-fg-muted">{t("noticesMore", { count: more })}</p>
      )}
    </section>
  );
}

/** Newest notices on the locked screen. Falls back to the last saved feed when offline. */
export function LockedNotices() {
  const { data, isError } = usePublicFeed();
  const [offlineFeed, setOfflineFeed] = useState<PublicFeed | null>(null);
  useEffect(() => {
    if (isError && !data)
      cachedFeed()
        .then((feed) => setOfflineFeed(feed ?? null))
        .catch(() => undefined);
  }, [data, isError]);
  const feed = data ?? offlineFeed;
  if (!feed) return null;
  const notices = publicNotices(feed);
  return (
    <PublicNotices
      brief
      recalls={notices.slice(0, LOCKED_NOTICE_COUNT)}
      lots={feed.lots}
      more={notices.length - LOCKED_NOTICE_COUNT}
    />
  );
}
