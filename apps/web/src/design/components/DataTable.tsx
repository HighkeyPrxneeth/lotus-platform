import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { cn } from "../cn";
import { Skeleton } from "./Skeleton";

export interface Column<Row> {
  id: string;
  header: ReactNode;
  cell: (row: Row) => ReactNode;
  /** Returning a value makes the column sortable. */
  sortValue?: (row: Row) => string | number | bigint;
  align?: "left" | "right";
  /** Tailwind width class for the column, e.g. "w-32". */
  width?: string;
  /** On phones the primary column becomes the card title. */
  primary?: boolean;
  /** Hidden in the phone card layout (for low-value columns). */
  hideOnMobile?: boolean;
}

type SortState = { id: string; direction: "asc" | "desc" } | null;

export interface DataTableProps<Row> {
  columns: Column<Row>[];
  rows: Row[] | undefined;
  rowKey: (row: Row) => string;
  /** Shows skeleton rows in place of data. */
  loading?: boolean;
  skeletonRows?: number;
  /** Rendered when there are no rows: usually an <EmptyState>. */
  empty?: ReactNode;
  onRowClick?: (row: Row) => void;
  initialSort?: SortState;
  caption?: string;
  /** Narrower cell padding, for tables with many numeric columns. */
  compact?: boolean;
  className?: string;
}

function compare(a: string | number | bigint, b: string | number | bigint) {
  if (typeof a === "string" && typeof b === "string") return a.localeCompare(b);
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Sortable data table. At phone widths each row collapses into a card: the primary column is the
 * title and the remaining columns become label/value pairs.
 */
export function DataTable<Row>({
  columns,
  rows,
  rowKey,
  loading,
  skeletonRows = 5,
  empty,
  onRowClick,
  initialSort = null,
  caption,
  compact,
  className,
}: DataTableProps<Row>) {
  const [sort, setSort] = useState<SortState>(initialSort);

  const sorted = useMemo(() => {
    if (!rows || !sort) return rows ?? [];
    const column = columns.find((c) => c.id === sort.id);
    if (!column?.sortValue) return rows;
    const value = column.sortValue;
    const result = [...rows].sort((a, b) => compare(value(a), value(b)));
    return sort.direction === "desc" ? result.reverse() : result;
  }, [rows, sort, columns]);

  const toggleSort = (id: string) =>
    setSort((current) =>
      current?.id !== id
        ? { id, direction: "asc" }
        : current.direction === "asc"
          ? { id, direction: "desc" }
          : null,
    );

  const primary = columns.find((c) => c.primary) ?? columns[0];
  const secondary = columns.filter((c) => c !== primary && !c.hideOnMobile);
  const showEmpty = !loading && sorted.length === 0;

  return (
    <div className={cn("min-w-0", className)}>
      <div className="hidden overflow-x-auto rounded-lg border border-border bg-surface shadow-xs sm:block">
        <table className="w-full border-collapse text-base">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr className="border-b border-border bg-surface-2/60">
              {columns.map((column) => {
                const active = sort?.id === column.id ? sort.direction : null;
                return (
                  <th
                    key={column.id}
                    scope="col"
                    aria-sort={
                      active === "asc" ? "ascending" : active === "desc" ? "descending" : undefined
                    }
                    className={cn(
                      "h-9 text-left text-sm font-medium whitespace-nowrap text-fg-muted",
                      compact ? "px-2.5 first:pl-4 last:pr-4" : "px-4",
                      column.align === "right" && "text-right",
                      column.width,
                    )}
                  >
                    {column.sortValue ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(column.id)}
                        className={cn(
                          "-mx-1 inline-flex items-center gap-1 rounded px-1 hover:text-fg",
                          active && "text-fg",
                        )}
                      >
                        {column.header}
                        {active === "asc" ? (
                          <ArrowUp className="size-3.5" aria-hidden />
                        ) : active === "desc" ? (
                          <ArrowDown className="size-3.5" aria-hidden />
                        ) : (
                          <ChevronsUpDown className="size-3.5 text-fg-subtle" aria-hidden />
                        )}
                      </button>
                    ) : (
                      column.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {loading
              ? Array.from({ length: skeletonRows }, (_, index) => (
                  <tr key={index} className="border-b border-border last:border-0">
                    {columns.map((column) => (
                      <td key={column.id} className="h-11 px-4">
                        <Skeleton className={cn("h-3.5", index % 2 ? "w-3/5" : "w-4/5")} />
                      </td>
                    ))}
                  </tr>
                ))
              : sorted.map((row) => (
                  <tr
                    key={rowKey(row)}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    tabIndex={onRowClick ? 0 : undefined}
                    onKeyDown={
                      onRowClick
                        ? (event) => {
                            // Buttons and links inside the row keep their own keys.
                            if (event.target !== event.currentTarget) return;
                            if (event.key !== "Enter" && event.key !== " ") return;
                            event.preventDefault();
                            onRowClick(row);
                          }
                        : undefined
                    }
                    className={cn(
                      "border-b border-border transition-colors duration-150 last:border-0",
                      onRowClick &&
                        "cursor-pointer hover:bg-surface-2/60 focus-visible:bg-surface-2/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
                    )}
                  >
                    {columns.map((column) => (
                      <td
                        key={column.id}
                        className={cn(
                          "h-11 py-2 align-middle text-fg tabular-nums",
                          compact ? "px-2.5 first:pl-4 last:pr-4" : "px-4",
                          column.align === "right" && "text-right",
                        )}
                      >
                        {column.cell(row)}
                      </td>
                    ))}
                  </tr>
                ))}
          </tbody>
        </table>
        {showEmpty && empty}
      </div>

      <ul className="grid gap-2 sm:hidden" aria-label={caption}>
        {loading
          ? Array.from({ length: Math.min(skeletonRows, 3) }, (_, index) => (
              <li key={index} className="rounded-lg border border-border bg-surface p-4">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="mt-3 h-3 w-full" />
                <Skeleton className="mt-2 h-3 w-4/5" />
              </li>
            ))
          : sorted.map((row) => (
              <li key={rowKey(row)}>
                <div
                  role={onRowClick ? "button" : undefined}
                  tabIndex={onRowClick ? 0 : undefined}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  onKeyDown={
                    onRowClick
                      ? (event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            onRowClick(row);
                          }
                        }
                      : undefined
                  }
                  className="rounded-lg border border-border bg-surface p-4 shadow-xs"
                >
                  {primary && (
                    <div className="min-w-0 font-medium text-fg">{primary.cell(row)}</div>
                  )}
                  {secondary.length > 0 && (
                    <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-base">
                      {secondary.map((column) => (
                        <div key={column.id} className="contents">
                          <dt className="text-sm text-fg-subtle">{column.header}</dt>
                          <dd className="min-w-0 text-right text-fg tabular-nums">
                            {column.cell(row)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
              </li>
            ))}
        {showEmpty && <li className="rounded-lg border border-border bg-surface">{empty}</li>}
      </ul>
    </div>
  );
}
