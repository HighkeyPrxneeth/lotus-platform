// One row of a role's to-do list on the overview page, shared by the role panels.
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";

/**
 * One line of a to-do list in the Overview panels: what is waiting, how much of it, and a link to
 * deal with it.
 */
export function TaskRow({
  to,
  title,
  detail,
  count,
}: {
  to: string;
  title: ReactNode;
  detail: ReactNode;
  count?: number;
}) {
  return (
    <li>
      <Link
        to={to}
        className="group flex items-center gap-3 px-5 py-3 transition-colors duration-150 ease-out hover:bg-surface-2/60"
      >
        {count !== undefined && (
          <span className="w-8 shrink-0 text-center text-lg font-semibold text-fg tabular-nums">
            {count}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-fg">{title}</span>
          <span className="block text-sm text-fg-muted">{detail}</span>
        </span>
        <ArrowRight
          className="size-4 shrink-0 text-fg-subtle transition-transform duration-150 ease-out group-hover:translate-x-0.5"
          aria-hidden
        />
      </Link>
    </li>
  );
}
