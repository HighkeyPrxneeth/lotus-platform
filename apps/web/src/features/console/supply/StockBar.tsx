/**
 * Pictures of one lot's stock split into buckets (available, in transit, quarantine, dispensed,
 * returned, lost): a thin stacked bar, a color legend, and a list of exact values.
 */
import { cn, Tooltip } from "@/design";
import type { Stock } from "@/lib/api/types";
import { formatQuantity } from "@/lib/format";
import { BUCKETS, bucketValues } from "@/lib/console/supply";

/** `part` as a percent of `total` to two decimal places, worked out in bigint so it stays exact. */
const percent = (part: bigint, total: bigint) => Number((part * 10_000n) / total) / 100;

/** One lot's units split by bucket. Exact values sit in the tooltip and in the adjacent table. */
export function StockBar({ stock, className }: { stock: Stock; className?: string }) {
  const values = bucketValues(stock);
  const nonEmptyBuckets = BUCKETS.filter((bucket) => values[bucket.key] > 0n);
  const total = nonEmptyBuckets.reduce((sum, bucket) => sum + values[bucket.key], 0n);
  const summary = nonEmptyBuckets
    .map((bucket) => `${bucket.label} ${formatQuantity(values[bucket.key])}`)
    .join(", ");
  // An empty stock is a plain grey track.
  if (total === 0n)
    return <div className={cn("h-2 rounded-full bg-surface-3", className)} aria-hidden />;
  return (
    <Tooltip
      content={
        <span className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5">
          {nonEmptyBuckets.map((bucket) => (
            <span key={bucket.key} className="contents">
              <span className="flex items-center gap-1.5 text-fg-muted">
                <span className={cn("size-2 rounded-[2px]", bucket.swatch)} aria-hidden />
                {bucket.label}
              </span>
              <span className="text-right text-fg tabular-nums">
                {formatQuantity(values[bucket.key])}
              </span>
            </span>
          ))}
        </span>
      }
    >
      <div
        role="img"
        tabIndex={0}
        aria-label={`Stock split: ${summary}`}
        className={cn("flex h-2 gap-0.5 rounded-full", className)}
      >
        {/* Each segment grows in proportion to its share; min-w-1 keeps tiny shares visible. */}
        {nonEmptyBuckets.map((bucket) => (
          <span
            key={bucket.key}
            className={cn(
              "min-w-1 rounded-[2px] first:rounded-l-full last:rounded-r-full",
              bucket.swatch,
            )}
            style={{ flexGrow: percent(values[bucket.key], total) }}
          />
        ))}
      </div>
    </Tooltip>
  );
}

/** The color key for every bucket. */
export function BucketLegend({ className }: { className?: string }) {
  return (
    <ul className={cn("flex flex-wrap gap-x-4 gap-y-1 text-sm text-fg-muted", className)}>
      {BUCKETS.map((bucket) => (
        <li key={bucket.key} className="flex items-center gap-1.5">
          <span className={cn("size-2 rounded-[2px]", bucket.swatch)} aria-hidden />
          {bucket.label}
        </li>
      ))}
    </ul>
  );
}

/** Label and value for every bucket, empty ones included, for detail panels. */
export function BucketList({ stock }: { stock: Stock }) {
  const values = bucketValues(stock);
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-base sm:grid-cols-3">
      {BUCKETS.map((bucket) => (
        <div key={bucket.key} className="flex items-center justify-between gap-2">
          <dt className="flex items-center gap-1.5 text-fg-muted">
            <span className={cn("size-2 rounded-[2px]", bucket.swatch)} aria-hidden />
            {bucket.label}
          </dt>
          <dd className="font-medium text-fg tabular-nums">{formatQuantity(values[bucket.key])}</dd>
        </div>
      ))}
    </dl>
  );
}
