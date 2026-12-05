// What a list, table or page shows when it has nothing in it yet.
import type { ReactNode } from "react";
import { cn } from "../cn";

export interface EmptyStateProps {
  icon?: ReactNode;
  title: ReactNode;
  /** Guidance: what this area will contain and how to get started. */
  description?: ReactNode;
  action?: ReactNode;
  /** Bordered empty states stand alone; unbordered ones sit inside a card or table. */
  bordered?: boolean;
  className?: string;
}

/** An icon, a title and a hint about what will appear here, with an optional action. */
export function EmptyState({
  icon,
  title,
  description,
  action,
  bordered,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center px-6 py-10 text-center",
        bordered && "rounded-lg border border-dashed border-border-strong",
        className,
      )}
    >
      {icon && (
        <div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-surface text-fg-muted shadow-xs [&_svg]:size-5">
          {icon}
        </div>
      )}
      <h3 className="text-base font-semibold text-fg">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-base text-fg-muted">{description}</p>}
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}
