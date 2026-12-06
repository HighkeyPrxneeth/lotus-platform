// A titled block of content inside a page, with optional description and actions.
import type { ReactNode } from "react";
import { cn } from "../cn";

export interface SectionProps {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}

/** A titled group of content within a page. Sections stack with 32px between them. */
export function Section({ title, description, actions, children, className, id }: SectionProps) {
  return (
    <section
      id={id}
      className={cn("min-w-0 [&+&]:mt-8", className)}
      aria-labelledby={title && id ? `${id}-title` : undefined}
    >
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            {title && (
              <h2 id={id ? `${id}-title` : undefined} className="text-lg font-semibold text-fg">
                {title}
              </h2>
            )}
            {description && <p className="mt-0.5 text-base text-fg-muted">{description}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}
