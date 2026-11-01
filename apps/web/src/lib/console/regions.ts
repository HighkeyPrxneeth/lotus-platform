import type { RegionalRelease } from "@/lib/api/types";

/** The lowest count a released cell can hold: anything smaller is suppressed. */
export const MIN_RELEASED = 5;
export const HEAT_STEPS = 5;

export type RegionCell = RegionalRelease["cells"][number];

/** The union of regions in the release, so every row of the grid lines up. */
export const regionsIn = (releases: readonly RegionalRelease[]) =>
  [...new Set(releases.flatMap((release) => release.cells.map((cell) => cell.region)))].sort(
    (a, b) => a - b,
  );

/** The largest released count. Suppressed cells never influence the scale. */
export const largestReleased = (releases: readonly RegionalRelease[]) =>
  Math.max(0, ...releases.flatMap((release) => release.cells.map((cell) => cell.records ?? 0)));

/** Quantizes a released count onto 0…HEAT_STEPS-1 across the released range. */
export function heatStep(records: number, largest: number): number {
  const span = largest - MIN_RELEASED + 1;
  if (span <= 1) return HEAT_STEPS - 1;
  const position = (records - MIN_RELEASED) / span;
  return Math.min(HEAT_STEPS - 1, Math.max(0, Math.floor(position * HEAT_STEPS)));
}
