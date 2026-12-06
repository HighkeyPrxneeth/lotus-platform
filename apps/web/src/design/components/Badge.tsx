// Small rounded labels, and the Tone type (neutral, accent, success, warning, danger, info) that
// the other colored components share.
import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "../cn";

export type Tone = "neutral" | "accent" | "success" | "warning" | "danger" | "info";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: Tone;
  variant?: "soft" | "outline";
  icon?: ReactNode;
}

/** Tinted fill, for most labels. */
const soft: Record<Tone, string> = {
  neutral: "bg-surface-2 text-fg-muted border-border",
  accent: "bg-accent-soft text-accent-text border-transparent",
  success: "bg-success-soft text-success-text border-transparent",
  warning: "bg-warning-soft text-warning-text border-transparent",
  danger: "bg-danger-soft text-danger-text border-transparent",
  info: "bg-info-soft text-info-text border-transparent",
};

/** Colored border on no fill, for quieter labels. */
const outline: Record<Tone, string> = {
  neutral: "text-fg-muted border-border-strong",
  accent: "text-accent-text border-accent/40",
  success: "text-success-text border-success/40",
  warning: "text-warning-text border-warning/40",
  danger: "text-danger-text border-danger/40",
  info: "text-info-text border-info/40",
};

/** A compact label. Semantic tones always carry text, so color is never the only signal. */
export function Badge({
  tone = "neutral",
  variant = "soft",
  icon,
  className,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex h-5 max-w-full shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 text-xs font-medium",
        "[&_svg]:size-3 [&_svg]:shrink-0",
        variant === "soft" ? soft[tone] : outline[tone],
        className,
      )}
      {...props}
    >
      {icon}
      <span className="truncate">{children}</span>
    </span>
  );
}
