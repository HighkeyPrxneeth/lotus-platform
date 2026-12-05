/**
 * The status strip above the counter steps. It tells the pharmacist, in one line, whether the
 * medicine may be handed over yet: locked, blocked by a failed check, committing, or released.
 */
import { HandHelping, Lock, OctagonX } from "lucide-react";
import type { ReactNode } from "react";
import { Spinner, cn } from "@/design";

/** Medicine stays at the counter in every state except "released" (the ledger has committed). */
export type Handover = "locked" | "blocked" | "committing" | "released";

const styles: Record<Handover, string> = {
  locked: "border-border bg-surface-2 text-fg-muted",
  blocked: "border-danger/40 bg-danger-soft text-danger-text",
  committing: "border-info/30 bg-info-soft text-info-text",
  released: "border-success/40 bg-success-soft text-success-text",
};

const icons: Record<Handover, ReactNode> = {
  locked: <Lock aria-hidden />,
  blocked: <OctagonX aria-hidden />,
  committing: <Spinner />,
  released: <HandHelping aria-hidden />,
};

const titles: Record<Handover, string> = {
  locked: "Handover locked",
  blocked: "Do not hand over",
  committing: "Recording on the ledger",
  released: "Committed. Hand over the medicine.",
};

/** The one thing a pharmacist must never misread: may this medicine leave the counter yet? */
export function HandoverStrip({ state, children }: { state: Handover; children?: ReactNode }) {
  return (
    <div
      role="status"
      data-handover={state}
      className={cn(
        "flex items-center gap-3 rounded-lg border px-4 py-2.5 text-base [&_svg]:size-4 [&_svg]:shrink-0",
        styles[state],
      )}
    >
      {icons[state]}
      <p className="min-w-0">
        <span className="font-medium">{titles[state]}</span>
        {children && <span className="text-fg-muted"> · {children}</span>}
      </p>
    </div>
  );
}
