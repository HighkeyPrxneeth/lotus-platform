// A tile showing one key number with its label, such as "Lots on hand" on a dashboard.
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

/** Fill and color of the icon square for each tone. */
const iconTones = {
  default: "bg-surface-2 text-fg-muted",
  warning: "bg-warning-soft text-warning-text",
  danger: "bg-danger-soft text-danger-text",
  success: "bg-success-soft text-success-text",
};

/** Color of the big number for each tone. */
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
      className={cn(
        "min-w-0 rounded-lg border border-border bg-surface p-4 shadow-sm sm:p-5",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="line-clamp-2 text-sm font-medium text-fg-muted">{label}</span>
        {icon && (
          <span
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-[10px] [&_svg]:size-4",
              iconTones[tone],
            )}
          >
            {icon}
          </span>
        )}
      </div>
      {loading ? (
        <Skeleton className="mt-2.5 h-8 w-20" />
      ) : (
        <div
          className={cn(
            "mt-2 text-3xl font-bold tracking-[-0.02em] tabular-nums",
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
