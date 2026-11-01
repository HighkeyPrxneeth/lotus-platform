import { Check, CircleAlert, CloudOff, RefreshCw, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { Button, cn } from "@/design";
import { clockTime, relativeTime } from "@/lib/i18n";
import { useRecallCheck } from "../recall-context";
import { useT, useVault } from "../vault-context";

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

/** The one thing the app exists to answer: am I affected? */
export function StatusHero() {
  const t = useT();
  const { language } = useVault();
  const { state, checking, checkedAt, affected, unanswered, medicines, refresh } = useRecallCheck();
  const count = affected.length;
  const when = checkedAt ? relativeTime(checkedAt, language) : "";
  const clock = checkedAt ? clockTime(checkedAt, language) : "";

  let tone: Tone;
  let title: string;
  let body: string;
  if (unanswered.length) {
    tone = "action";
    title =
      unanswered.length === 1
        ? t("actionTitleOne")
        : t("actionTitleMany", { count: unanswered.length });
    body = t("affectedBody");
  } else if (state === "stale") {
    tone = "offline";
    title = t("staleTitle", { time: clock });
    body = t("staleBody");
  } else if (count) {
    tone = "responded";
    title = count === 1 ? t("actionDoneTitleOne") : t("actionDoneTitleMany", { count });
    body = t("actionDoneBody");
  } else if (state === "none") {
    tone = "offline";
    title = t("noCheckTitle");
    body = t("noCheckBody");
  } else if (state === "checking") {
    tone = "checking";
    title = t("checkingTitle");
    body = t("checkingBody");
  } else {
    tone = "safe";
    title = t("safeTitle");
    body = medicines.length ? t("safeBody") : t("safeBodyEmpty");
  }
  const style = tones[tone];

  return (
    <section
      aria-live="polite"
      data-status={tone}
      className={cn("overflow-hidden rounded-xl border", style.card)}
    >
      <div className="px-5 pt-6 pb-5">
        <span
          className={cn(
            "flex size-12 items-center justify-center rounded-full [&_svg]:size-6",
            style.badge,
          )}
        >
          {style.icon}
        </span>
        <h1
          className={cn("mt-4 text-[26px] leading-[1.2] font-semibold tracking-tight", style.title)}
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
        <p className="min-w-0 text-sm text-fg-muted">
          {state === "stale"
            ? t("checkedStale", { time: clock })
            : checkedAt
              ? t("checkedTime", { time: when })
              : t("checkingNow")}
        </p>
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
