// A colored status dot for live connections: the console's ledger indicator and activity drawer,
// the integrations activity stream and the landing page's network strip.
import { cn } from "../cn";

export type LiveState = "live" | "connecting" | "offline";

const colors: Record<LiveState, string> = {
  live: "bg-success text-success",
  connecting: "bg-warning text-warning",
  offline: "bg-fg-subtle text-fg-subtle",
};

/** A small status dot. Pulses only while live; the caller always pairs it with a text label. */
export function LiveDot({ state, className }: { state: LiveState; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-2 shrink-0 rounded-full",
        colors[state],
        state === "live" && "animate-pulse-dot",
        className,
      )}
    />
  );
}
