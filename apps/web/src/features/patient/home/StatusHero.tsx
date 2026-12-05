// The big status card at the top of Home: it answers "am I affected by a recall?" in one line, and
// shows when the public feed was last checked, with a button to check again. Text is translated.
import { Check, CircleAlert, CloudOff, RefreshCw, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { Button, cn } from "@/design";
import { clockTime, relativeTime } from "@/lib/i18n";
import { useRecallCheck } from "../recall-context";
import { useT, useVault, type Translate } from "../vault-context";

type Tone = "safe" | "action" | "responded" | "offline" | "checking";

const tones: Record<Tone, { card: string; badge: string; title: string; icon: ReactNode }> = {
  safe: {
    card: "border-success/25 bg-success-soft",
    badge: "bg-success text-white dark:text-black",
    title: "text-fg",
    icon: <Check aria-hidden />,
  },
  action: {
    card: "border-danger/30 bg-danger-soft",
    badge: "bg-danger-solid text-white",
    title: "text-fg",
    icon: <CircleAlert aria-hidden />,
  },
  responded: {
    card: "border-warning/30 bg-warning-soft",
    badge: "bg-warning text-white dark:text-black",
    title: "text-fg",
    icon: <ShieldCheck aria-hidden />,
  },
  offline: {
    card: "border-warning/30 bg-warning-soft",
    badge: "bg-warning text-white dark:text-black",
    title: "text-fg",
    icon: <CloudOff aria-hidden />,
  },
  checking: {
    card: "border-border bg-surface",
    badge: "bg-surface-3 text-fg-muted",
    title: "text-fg",
    icon: <RefreshCw aria-hidden className="motion-safe:animate-spin" />,
  },
};

type RecallCheck = ReturnType<typeof useRecallCheck>;

interface Headline {
  tone: Tone;
  title: string;
  body: string;
}

/**
 * Picks the one message to show, most important first: recalls still waiting for an answer, then
 * an offline copy of the feed, then recalls already answered, then no feed at all, then the first
 * check still running, and otherwise the all-clear.
 */
function chooseHeadline(
  check: Pick<RecallCheck, "state" | "affected" | "unanswered" | "medicines">,
  checkedClock: string,
  t: Translate,
): Headline {
  const { state, affected, unanswered, medicines } = check;
  if (unanswered.length) {
    const title =
      unanswered.length === 1
        ? t("actionTitleOne")
        : t("actionTitleMany", { count: unanswered.length });
    return { tone: "action", title, body: t("affectedBody") };
  }
  if (state === "stale")
    return {
      tone: "offline",
      title: t("staleTitle", { time: checkedClock }),
      body: t("staleBody"),
    };
  const affectedCount = affected.length;
  if (affectedCount) {
    const title =
      affectedCount === 1
        ? t("actionDoneTitleOne")
        : t("actionDoneTitleMany", { count: affectedCount });
    return { tone: "responded", title, body: t("actionDoneBody") };
  }
  if (state === "none")
    return { tone: "offline", title: t("noCheckTitle"), body: t("noCheckBody") };
  if (state === "checking")
    return { tone: "checking", title: t("checkingTitle"), body: t("checkingBody") };
  return {
    tone: "safe",
    title: t("safeTitle"),
    body: medicines.length ? t("safeBody") : t("safeBodyEmpty"),
  };
}

/** The one thing the app exists to answer: am I affected? */
export function StatusHero() {
  const t = useT();
  const { language } = useVault();
  const check = useRecallCheck();
  const { state, checking, checkedAt, refresh } = check;
  // Both are times of the last good check: "2 minutes ago" and "14:05".
  const checkedAgo = checkedAt ? relativeTime(checkedAt, language) : "";
  const checkedClock = checkedAt ? clockTime(checkedAt, language) : "";
  const { tone, title, body } = chooseHeadline(check, checkedClock, t);
  const toneStyle = tones[tone];

  let lastCheckText: string;
  if (state === "stale") lastCheckText = t("checkedStale", { time: checkedClock });
  else if (checkedAt) lastCheckText = t("checkedTime", { time: checkedAgo });
  else lastCheckText = t("checkingNow");

  return (
    <section
      aria-live="polite"
      data-status={tone}
      className={cn("overflow-hidden rounded-xl border", toneStyle.card)}
    >
      <div className="px-5 pt-6 pb-5">
        <span
          className={cn(
            "flex size-12 items-center justify-center rounded-full [&_svg]:size-6",
            toneStyle.badge,
          )}
        >
          {toneStyle.icon}
        </span>
        <h1
          className={cn(
            "mt-4 text-[26px] leading-[1.2] font-semibold tracking-tight",
            toneStyle.title,
          )}
        >
          {title}
        </h1>
        <p className="mt-2 text-lg leading-snug text-fg-muted">{body}</p>
        {tone === "action" && (
          <Button asChild variant="danger" className="mt-4 h-12 w-full text-lg">
            <Link to="/patient/alerts">{t("reviewRecall")}</Link>
          </Button>
        )}
      </div>
      <div className="flex min-h-12 items-center justify-between gap-3 border-t border-fg/5 px-5 py-1.5">
        <p className="min-w-0 text-sm text-fg-muted">{lastCheckText}</p>
        <Button
          variant="ghost"
          size="sm"
          className="h-9 px-2 text-fg"
          onClick={() => void refresh()}
          disabled={checking}
          leadingIcon={
            <RefreshCw aria-hidden className={cn(checking && "motion-safe:animate-spin")} />
          }
        >
          {checking ? t("checkingNow") : t("checkNow")}
        </Button>
      </div>
    </section>
  );
}
