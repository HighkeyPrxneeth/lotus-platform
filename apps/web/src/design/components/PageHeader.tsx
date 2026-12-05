// The heading block at the top of every screen.
import type { ReactNode } from "react";
import { cn } from "../cn";

export interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  /** Small line above the title: the workspace, record type or a breadcrumb. */
  eyebrow?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

/** The top of a screen: title, one-sentence purpose, primary actions on the right. */
export function PageHeader({ title, description, eyebrow, actions, className }: PageHeaderProps) {
  return (
    <header
      className={cn(
        "flex flex-col gap-4 pb-6 sm:flex-row sm:items-end sm:justify-between",
        className,
      )}
    >
      <div className="min-w-0">
        {eyebrow && <div className="mb-1.5 text-sm font-medium text-fg-subtle">{eyebrow}</div>}
        <h1 className="text-[28px] leading-[34px] font-bold tracking-[-0.025em] text-fg sm:text-3xl">
          {title}
        </h1>
        {description && <p className="mt-1.5 max-w-2xl text-base text-fg-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
