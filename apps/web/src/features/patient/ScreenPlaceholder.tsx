import type { ReactNode } from "react";
import { Badge, EmptyState } from "@/design";

export interface ScreenPlaceholderProps {
  title: string;
  description: string;
  icon: ReactNode;
  /** What the finished screen does, shown as guidance in the empty state. */
  purpose: string;
}

/** Temporary body for patient and guardian screens that are not implemented yet. */
export function ScreenPlaceholder({ title, description, icon, purpose }: ScreenPlaceholderProps) {
  return (
    <>
      <header className="pb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-fg">{title}</h1>
        <p className="mt-1.5 text-base text-fg-muted">{description}</p>
      </header>
      <div className="rounded-xl border border-border bg-surface shadow-xs">
        <EmptyState
          icon={icon}
          title={`${title} is not available yet`}
          description={purpose}
          action={<Badge>In progress</Badge>}
        />
      </div>
    </>
  );
}
