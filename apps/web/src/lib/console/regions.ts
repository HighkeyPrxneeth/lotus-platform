// Helpers for the regional heat map of patient reports about a recall. Counts below a floor are
// suppressed (left out) before they reach the browser, so a small group of people cannot be singled
// out.
import type { RegionalRelease } from "@/lib/api/types";

/** The lowest count a released cell can hold: anything smaller is suppressed. */
export const MIN_RELEASED = 5;
/** How many shades the heat map uses, from lightest to darkest. */
export const HEAT_STEPS = 5;

export type RegionCell = RegionalRelease["cells"][number];

/** The union of regions in the release, so every row of the grid lines up. */
export const regionsIn = (releases: readonly RegionalRelease[]) => {
  const regions = releases.flatMap((release) => release.cells.map((cell) => cell.region));
  return [...new Set(regions)].sort((a, b) => a - b);
};

/** The largest released count. Suppressed cells (records null) never influence the scale. */
export const largestReleased = (releases: readonly RegionalRelease[]) =>
  Math.max(0, ...releases.flatMap((release) => release.cells.map((cell) => cell.records ?? 0)));

/**
 * Quantizes a released count onto 0…HEAT_STEPS-1 across the released range: the range from
 * MIN_RELEASED to the largest count is cut into equal bands, one per shade.
 */
export function heatStep(records: number, largest: number): number {
  const span = largest - MIN_RELEASED + 1;
  if (span <= 1) return HEAT_STEPS - 1;
  const position = (records - MIN_RELEASED) / span;
  return Math.min(HEAT_STEPS - 1, Math.max(0, Math.floor(position * HEAT_STEPS)));
}
