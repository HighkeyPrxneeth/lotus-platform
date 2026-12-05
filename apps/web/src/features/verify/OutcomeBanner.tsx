// The large result banner on the verify page: a colored card with an icon, a title and plain
// advice for each possible outcome of a pack check.
import { CalendarX2, CircleHelp, SearchX, ShieldAlert, ShieldCheck, WifiOff } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/design";
import type { VerifyOutcome } from "./outcome";

interface OutcomeCopy {
  title: string;
  body: string;
  icon: ReactNode;
  frame: string;
  badge: string;
}

const outcomeCopy: Record<VerifyOutcome, OutcomeCopy> = {
  registered: {
    title: "Registered lot",
    body: "This product and lot are on the LOTUS registry, in date, with no recall.",
    icon: <ShieldCheck />,
    frame: "border-success/35 bg-success-soft",
    badge: "bg-success text-white dark:text-black",
  },
  expired: {
    title: "Registered, but expired",
    body: "This lot is on the registry but is past its expiry date. Don’t use it; ask your pharmacist for a replacement.",
    icon: <CalendarX2 />,
    frame: "border-warning/40 bg-warning-soft",
    badge: "bg-warning text-white dark:text-black",
  },
  recalled: {
    title: "This lot has been recalled",
    body: "An official recall covers this lot. Follow the instructions below, and don’t stop a prescribed medicine without talking to a clinician.",
    icon: <ShieldAlert />,
    frame: "border-danger/40 bg-danger-soft",
    badge: "bg-danger-solid text-white",
  },
  "not-found": {
    title: "Not found in the registry",
    body: "No registered lot matches this product code and lot number. Coverage may be incomplete, and a counterfeit is also possible. Ask your pharmacy to confirm where the pack came from.",
    icon: <SearchX />,
    frame: "border-border-strong bg-surface-2",
    badge: "bg-fg text-bg",
  },
  offline: {
    title: "You’re offline",
    body: "Checking a pack needs a connection to the registry. Reconnect and try again.",
    icon: <WifiOff />,
    frame: "border-info/35 bg-info-soft",
    badge: "bg-info text-white dark:text-black",
  },
  unknown: {
    title: "The check couldn’t be completed",
    body: "The registry didn’t return a usable answer. This says nothing about the pack itself. Try again in a moment.",
    icon: <CircleHelp />,
    frame: "border-dashed border-border-strong bg-surface",
    badge: "bg-surface-3 text-fg",
  },
};

export function OutcomeBanner({
  outcome,
  detail,
  action,
}: {
  outcome: VerifyOutcome;
  detail?: ReactNode;
  action?: ReactNode;
}) {
  const copy = outcomeCopy[outcome];
  return (
    <div
      // A recall or an unexpected error is announced at once by screen readers; the rest (including
      // being offline) wait politely.
      role={outcome === "recalled" || outcome === "unknown" ? "alert" : "status"}
      data-outcome={outcome}
      className={cn(
        "flex flex-col gap-4 rounded-xl border p-5 sm:flex-row sm:items-start",
        copy.frame,
      )}
    >
      <span
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-full [&_svg]:size-5",
          copy.badge,
        )}
      >
        {copy.icon}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-xl font-semibold tracking-tight text-fg">{copy.title}</h2>
        <p className="mt-1 text-base text-fg-muted">{copy.body}</p>
        {detail && <div className="mt-2 text-sm text-fg-subtle">{detail}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
