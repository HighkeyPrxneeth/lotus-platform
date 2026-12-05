// A rounded label with an icon for the state of a record, such as Pending or Recalled.
import { CircleCheck, CircleDashed, CircleX, Clock, Info } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../cn";
import type { Tone } from "./Badge";

export interface StatusPillProps {
  tone: Tone;
  children: ReactNode;
  /** Overrides the default icon for the tone. */
  icon?: ReactNode;
  size?: "sm" | "md";
  className?: string;
}

const styles: Record<Tone, string> = {
  neutral: "bg-surface-2 text-fg-muted",
  accent: "bg-accent-soft text-accent-text",
  success: "bg-success-soft text-success-text",
  warning: "bg-warning-soft text-warning-text",
  danger: "bg-danger-soft text-danger-text",
  info: "bg-info-soft text-info-text",
};

const icons: Record<Tone, ReactNode> = {
  neutral: <CircleDashed aria-hidden />,
  accent: <CircleCheck aria-hidden />,
  success: <CircleCheck aria-hidden />,
  warning: <Clock aria-hidden />,
  danger: <CircleX aria-hidden />,
  info: <Info aria-hidden />,
};

/** A status: icon + label on a tinted pill. Use for record states (pending, accepted, recalled…). */
export function StatusPill({ tone, children, icon, size = "sm", className }: StatusPillProps) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full shrink-0 items-center gap-1 whitespace-nowrap rounded-full font-medium",
        size === "sm" ? "h-5 px-2 text-xs [&_svg]:size-3" : "h-7 px-2.5 text-sm [&_svg]:size-3.5",
        "[&_svg]:shrink-0",
        styles[tone],
        className,
      )}
    >
      {icon ?? icons[tone]}
      <span className="truncate">{children}</span>
    </span>
  );
}
