import type { ReactNode } from "react";
import { cn } from "../cn";
import { Skeleton } from "./Skeleton";

export interface StatProps {
  label: ReactNode;
  value: ReactNode;
  /** Secondary line under the value: a comparison, unit or short explanation. */
  hint?: ReactNode;
  icon?: ReactNode;
  loading?: boolean;
  tone?: "default" | "warning" | "danger" | "success";
  className?: string;
}

const valueTones = {
  default: "text-fg",
  warning: "text-warning-text",
  danger: "text-danger-text",
  success: "text-success-text",
};

/** A single figure with a label. Numbers use tabular figures so columns of stats line up. */
export function Stat({
  label,
  value,
  hint,
  icon,
  loading,
  tone = "default",
  className,
}: StatProps) {
  return (
    <div
      className={cn("min-w-0 rounded-lg border border-border bg-surface p-4 shadow-xs", className)}
    >
      <div className="flex items-center justify-between gap-2 text-sm text-fg-muted">
        <span className="truncate">{label}</span>
        {icon && <span className="text-fg-subtle [&_svg]:size-4">{icon}</span>}
      </div>
      {loading ? (
        <Skeleton className="mt-2.5 h-7 w-20" />
      ) : (
        <div
          className={cn(
            "mt-1.5 text-2xl font-semibold tracking-tight tabular-nums",
            valueTones[tone],
          )}
        >
          {value}
        </div>
      )}
      {hint && !loading && <div className="mt-1 line-clamp-2 text-sm text-fg-subtle">{hint}</div>}
    </div>
  );
}
