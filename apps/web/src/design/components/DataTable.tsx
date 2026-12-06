// A sortable table for lists of records. On phones each row turns into a card instead, because a
// wide table cannot fit on a narrow screen.
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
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

type SortDirection = "asc" | "desc";
type SortState = { id: string; direction: SortDirection } | null;
type SortValue = string | number | bigint;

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

/** Orders two sort values: two strings in the reader's language order, anything else by size. */
function compare(a: SortValue, b: SortValue) {
  if (typeof a === "string" && typeof b === "string") return a.localeCompare(b);
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** The rows in the chosen order. With no sort, or a column that cannot sort, the order is kept. */
function sortRows<Row>(rows: Row[] | undefined, columns: Column<Row>[], sort: SortState): Row[] {
  if (!rows || !sort) return rows ?? [];
  const column = columns.find((candidate) => candidate.id === sort.id);
  if (!column?.sortValue) return rows;
  const value = column.sortValue;
  const result = [...rows].sort((a, b) => compare(value(a), value(b)));
  return sort.direction === "desc" ? result.reverse() : result;
}

/** Clicking a header cycles its column through ascending, descending, then unsorted. */
function nextSort(current: SortState, id: string): SortState {
  if (current?.id !== id) return { id, direction: "asc" };
  if (current.direction === "asc") return { id, direction: "desc" };
  return null;
}

/** The aria-sort value that tells screen readers how a column is sorted. */
function ariaSort(active: SortDirection | null) {
  if (active === "asc") return "ascending";
  if (active === "desc") return "descending";
  return undefined;
}

/** Cell padding: compact tables keep the usual 16px only at the outer edges. */
function cellPadding(compact: boolean | undefined) {
  return compact ? "px-2.5 first:pl-4 last:pr-4" : "px-4";
}

/** Enter or Space on a focused row or card opens it, like a click. */
function isActivationKey(event: KeyboardEvent) {
  return event.key === "Enter" || event.key === " ";
}

/** The arrow beside a sortable header: up, down, or a double arrow while unsorted. */
function SortIcon({ active }: { active: SortDirection | null }) {
  if (active === "asc") return <ArrowUp className="size-3.5" aria-hidden />;
  if (active === "desc") return <ArrowDown className="size-3.5" aria-hidden />;
  return <ChevronsUpDown className="size-3.5 text-fg-subtle" aria-hidden />;
}

/** One column heading. A sortable column's heading is a button that changes the sort. */
function HeaderCell<Row>({
  column,
  active,
  compact,
  onToggleSort,
}: {
  column: Column<Row>;
  /** The direction this column is sorted in, or null when the table is sorted by another. */
  active: SortDirection | null;
  compact: boolean | undefined;
  onToggleSort: (id: string) => void;
}) {
  return (
    <th
      scope="col"
      aria-sort={ariaSort(active)}
      className={cn(
        "h-9 text-left text-sm font-medium whitespace-nowrap text-fg-muted",
        cellPadding(compact),
        column.align === "right" && "text-right",
        column.width,
      )}
    >
      {column.sortValue ? (
        <button
          type="button"
          onClick={() => onToggleSort(column.id)}
          className={cn(
            "-mx-1 inline-flex items-center gap-1 rounded px-1 hover:text-fg",
            active && "text-fg",
          )}
        >
          {column.header}
          <SortIcon active={active} />
        </button>
      ) : (
        column.header
      )}
    </th>
  );
}

/** Gray placeholder rows for the table while data loads. */
function SkeletonTableRows<Row>({ columns, count }: { columns: Column<Row>[]; count: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, index) => (
        <tr key={index} className="border-b border-border last:border-0">
          {columns.map((column) => (
            <td key={column.id} className="h-11 px-4">
              {/* Alternate widths so the placeholder looks like real, uneven text. */}
              <Skeleton className={cn("h-3.5", index % 2 ? "w-3/5" : "w-4/5")} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

/**
 * One record as a table row. With onRowClick the row can also be focused and opened by keyboard.
 */
function TableRow<Row>({
  row,
  columns,
  compact,
  onRowClick,
}: {
  row: Row;
  columns: Column<Row>[];
  compact: boolean | undefined;
  onRowClick: ((row: Row) => void) | undefined;
}) {
  return (
    <tr
      onClick={onRowClick ? () => onRowClick(row) : undefined}
      tabIndex={onRowClick ? 0 : undefined}
      onKeyDown={
        onRowClick
          ? (event) => {
              // Buttons and links inside the row keep their own keys.
              if (event.target !== event.currentTarget) return;
              if (!isActivationKey(event)) return;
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
            cellPadding(compact),
            column.align === "right" && "text-right",
          )}
        >
          {column.cell(row)}
        </td>
      ))}
    </tr>
  );
}

/** Placeholder cards for the phone layout while data loads. */
function SkeletonCards({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, index) => (
        <li key={index} className="rounded-lg border border-border bg-surface p-4">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="mt-3 h-3 w-full" />
          <Skeleton className="mt-2 h-3 w-4/5" />
        </li>
      ))}
    </>
  );
}

/**
 * One record as a phone card: the primary column as its title, the rest as label and value pairs.
 */
function RowCard<Row>({
  row,
  primary,
  secondary,
  onRowClick,
}: {
  row: Row;
  primary: Column<Row> | undefined;
  secondary: Column<Row>[];
  onRowClick: ((row: Row) => void) | undefined;
}) {
  return (
    <li>
      <div
        role={onRowClick ? "button" : undefined}
        tabIndex={onRowClick ? 0 : undefined}
        onClick={onRowClick ? () => onRowClick(row) : undefined}
        onKeyDown={
          onRowClick
            ? (event) => {
                if (isActivationKey(event)) {
                  event.preventDefault();
                  onRowClick(row);
                }
              }
            : undefined
        }
        className="rounded-lg border border-border bg-surface p-4 shadow-xs"
      >
        {primary && <div className="min-w-0 font-medium text-fg">{primary.cell(row)}</div>}
        {secondary.length > 0 && (
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-base">
            {secondary.map((column) => (
              <div key={column.id} className="contents">
                <dt className="text-sm text-fg-subtle">{column.header}</dt>
                <dd className="min-w-0 text-right text-fg tabular-nums">{column.cell(row)}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </li>
  );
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
  const sorted = useMemo(() => sortRows(rows, columns, sort), [rows, sort, columns]);
  const toggleSort = (id: string) => setSort((current) => nextSort(current, id));

  // The phone card's title comes from the primary column, or the first column if none is marked.
  const primary = columns.find((column) => column.primary) ?? columns[0];
  const secondary = columns.filter((column) => column !== primary && !column.hideOnMobile);
  const showEmpty = !loading && sorted.length === 0;

  return (
    <div className={cn("min-w-0", className)}>
      {/* Tablet width and up: a real table. */}
      <div className="hidden overflow-x-auto rounded-lg border border-border bg-surface shadow-xs sm:block">
        <table className="w-full border-collapse text-base">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr className="border-b border-border bg-surface-2/60">
              {columns.map((column) => (
                <HeaderCell
                  key={column.id}
                  column={column}
                  active={sort?.id === column.id ? sort.direction : null}
                  compact={compact}
                  onToggleSort={toggleSort}
                />
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <SkeletonTableRows columns={columns} count={skeletonRows} />
            ) : (
              sorted.map((row) => (
                <TableRow
                  key={rowKey(row)}
                  row={row}
                  columns={columns}
                  compact={compact}
                  onRowClick={onRowClick}
                />
              ))
            )}
          </tbody>
        </table>
        {showEmpty && empty}
      </div>

      {/* Phones: one card per row. */}
      <ul className="grid gap-2 sm:hidden" aria-label={caption}>
        {loading ? (
          <SkeletonCards count={Math.min(skeletonRows, 3)} />
        ) : (
          sorted.map((row) => (
            <RowCard
              key={rowKey(row)}
              row={row}
              primary={primary}
              secondary={secondary}
              onRowClick={onRowClick}
            />
          ))
        )}
        {showEmpty && <li className="rounded-lg border border-border bg-surface">{empty}</li>}
      </ul>
    </div>
  );
}
