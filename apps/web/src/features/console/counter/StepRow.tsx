/**
 * One numbered step in the counter's fill flow (patient code, pack, confirm, quantity, receipt).
 * An open step shows its content; a finished one collapses to a one-line summary.
 */
import { Check, X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { Button, cn } from "@/design";

export type StepState = "done" | "active" | "upcoming" | "blocked";

interface StepRowProps {
  number: number;
  title: string;
  state: StepState;
  /** One line shown once the step is complete. */
  summary?: ReactNode;
  onChange?: () => void;
  children?: ReactNode;
}

/** Colors of the numbered circle at the start of each step. */
const circleStyles: Record<StepState, string> = {
  done: "border-accent bg-accent text-accent-fg",
  active: "border-accent bg-accent-soft text-accent-text",
  upcoming: "border-border-strong bg-surface text-fg-subtle",
  blocked: "border-danger bg-danger-soft text-danger-text",
};

/** One stage of the fill. Hardware scanners type into whichever input has focus. */
export function StepRow({ number, title, state, summary, onChange, children }: StepRowProps) {
  const body = useRef<HTMLDivElement>(null);
  const open = (state === "active" || state === "blocked") && Boolean(children);

  // When a step opens, focus its first text field so a handheld scanner's typing lands there.
  // Only on devices with a mouse: on touch screens focusing would pop up the keyboard.
  useEffect(() => {
    if (!open || !window.matchMedia("(pointer: fine)").matches) return;
    body.current?.querySelector<HTMLInputElement>("input:not([type=file])")?.focus();
  }, [open]);

  return (
    <li className="p-4 sm:px-5" aria-current={state === "active" ? "step" : undefined}>
      <div className="flex items-center gap-3">
        <span
          className={cn(
            "flex size-6 shrink-0 items-center justify-center rounded-full border-[1.5px] text-xs font-semibold tabular-nums [&_svg]:size-3.5",
            circleStyles[state],
          )}
        >
          <StepMarker state={state} number={number} />
        </span>
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
          <h2
            className={cn(
              "text-base font-medium",
              state === "upcoming" ? "text-fg-subtle" : "text-fg",
            )}
          >
            {title}
          </h2>
          {state === "done" && summary && (
            <span className="min-w-0 truncate text-sm text-fg-muted">{summary}</span>
          )}
        </div>
        {state === "done" && onChange && (
          <Button size="sm" variant="ghost" onClick={onChange}>
            Change
          </Button>
        )}
      </div>
      {open && (
        <div ref={body} className="mt-4 sm:pl-9">
          {children}
        </div>
      )}
    </li>
  );
}

/** Inside the circle: a tick when done, a cross when blocked, otherwise the step number. */
function StepMarker({ state, number }: { state: StepState; number: number }) {
  if (state === "done") return <Check aria-hidden />;
  if (state === "blocked") return <X aria-hidden />;
  return number;
}
