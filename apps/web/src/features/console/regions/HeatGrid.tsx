/**
 * The regional heat grid: one row per recalled lot, one column per region, each cell shaded by how
 * many dispense records the region has. Regions with too few records are suppressed (hidden, so a
 * small group of patients can't be singled out) and drawn with hatching instead of a shade.
 */
import { EyeOff } from "lucide-react";
import { Link } from "react-router";
import { Tooltip, cn } from "@/design";
import type { Lot, Recall, RegionalRelease } from "@/lib/api/types";
import { formatQuantity } from "@/lib/format";
import { heatStep, type RegionCell } from "@/lib/console/regions";
import { recallClassNames } from "@/lib/roles";

/**
 * Accent share per step, one hue from faint to full. Text stays AA on every step in both themes.
 */
export const heatFills = [10, 24, 44, 72, 100].map(
  (share) => `color-mix(in oklab, var(--accent) ${share}%, var(--surface))`,
);
/** Text color per step, switching to the light accent text once the fill gets dark. */
const heatText = ["text-fg", "text-fg", "text-fg", "text-fg dark:text-accent-fg", "text-accent-fg"];

/** Diagonal hatching: it can't be read as a shade of the count scale. */
export const hatch =
  "repeating-linear-gradient(135deg, var(--surface-3) 0 4px, transparent 4px 8px)";

const tileClasses =
  "flex min-h-14 flex-col items-center justify-center rounded-md px-1 py-1.5 text-center";

/**
 * One region's cell for one recalled lot: "None" when the region has no records, a hatched "<5"
 * when its count is suppressed, otherwise the count on a shade scaled to the largest count shown.
 */
function Cell({ region, cell, largest }: { region: number; cell?: RegionCell; largest: number }) {
  const regionLabel = `Region ${region}`;
  if (!cell)
    return (
      <div role="cell" className={cn(tileClasses, "border border-border text-fg-subtle")}>
        <span className="text-xs sm:sr-only">{regionLabel}</span>
        <span className="text-sm" aria-label="no dispense records">
          None
        </span>
      </div>
    );
  if (cell.suppressed)
    return (
      <Tooltip content={`${regionLabel}: hidden to protect patients in a small group.`}>
        <div
          role="cell"
          tabIndex={0}
          style={{ backgroundImage: hatch }}
          className={cn(tileClasses, "border border-dashed border-border-strong text-fg-muted")}
        >
          <span className="text-xs sm:sr-only">{regionLabel}</span>
          <span className="flex items-center gap-1 text-sm font-medium">
            <EyeOff className="size-3 shrink-0" aria-hidden />
            &lt;5
          </span>
          <span className="text-xs">suppressed</span>
        </div>
      </Tooltip>
    );
  const step = heatStep(cell.records ?? 0, largest);
  const records = formatQuantity(cell.records ?? 0);
  return (
    <Tooltip content={`${regionLabel}: ${records} dispense records`}>
      <div
        role="cell"
        tabIndex={0}
        style={{ backgroundColor: heatFills[step] }}
        className={cn(tileClasses, heatText[step])}
      >
        <span className="text-xs sm:sr-only">{regionLabel}</span>
        <span className="text-lg font-semibold tabular-nums">{records}</span>
      </div>
    </Tooltip>
  );
}

/**
 * One recalled lot's row. On small screens the cells wrap in their own grid; from the sm
 * breakpoint the row shares the header's column layout, passed in as a CSS variable.
 */
function Row({
  release,
  recall,
  lot,
  regions,
  largest,
  columns,
}: {
  release: RegionalRelease;
  recall: Recall | undefined;
  lot: Lot | undefined;
  regions: number[];
  largest: number;
  columns: string;
}) {
  return (
    <div
      role="row"
      className="grid gap-x-1 gap-y-2 border-t border-border py-3 first:border-0 sm:items-center sm:py-1.5 sm:[grid-template-columns:var(--heat-columns)]"
      style={{ "--heat-columns": columns } as React.CSSProperties}
    >
      <div role="rowheader" className="min-w-0 pr-3">
        <Link
          to={`/console/recalls?id=${encodeURIComponent(release.recallId)}`}
          className="block truncate font-medium text-fg hover:underline"
        >
          {lot?.name ?? "Recalled lot"}
        </Link>
        <div className="truncate text-sm text-fg-subtle">
          Lot {lot?.lotNumber ?? "unknown"}
          {recall ? ` · ${recallClassNames[recall.classification]}` : ""}
        </div>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-1 sm:contents">
        {regions.map((region) => (
          <Cell
            key={region}
            region={region}
            cell={release.cells.find((candidate) => candidate.region === region)}
            largest={largest}
          />
        ))}
      </div>
    </div>
  );
}

export function HeatGrid({
  releases,
  regions,
  largest,
  recalls,
  lots,
}: {
  releases: RegionalRelease[];
  regions: number[];
  largest: number;
  recalls: Recall[];
  lots: Lot[];
}) {
  // The lot name column, then one equal column per region.
  const columns = `minmax(160px, 1.6fr) repeat(${regions.length}, minmax(64px, 1fr))`;
  return (
    <div role="table" aria-label="Dispense records by recall and region" className="min-w-0">
      <div
        role="row"
        className="hidden gap-x-1 pb-2 text-sm font-medium text-fg-muted sm:grid"
        style={{ gridTemplateColumns: columns }}
      >
        <div role="columnheader">Recalled lot</div>
        {regions.map((region) => (
          <div key={region} role="columnheader" className="text-center">
            Region {region}
          </div>
        ))}
      </div>
      {releases.map((release) => {
        const recall = recalls.find((candidate) => candidate.id === release.recallId);
        return (
          <Row
            key={release.recallId}
            release={release}
            recall={recall}
            lot={lots.find((lot) => lot.id === recall?.lotId)}
            regions={regions}
            largest={largest}
            columns={columns}
          />
        );
      })}
    </div>
  );
}
