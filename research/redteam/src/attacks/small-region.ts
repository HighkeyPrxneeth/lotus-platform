// A3: can per-region recall counts expose a patient where a rare drug reached only one or two?
import { regionalRelease } from "@lotus/domain";
import type { AttackResult } from "../result.ts";
import { prng } from "../stats.ts";

const RECALLS = 200;
const REGIONS = 30;
/** A region cell counting this many patients or fewer effectively names them. */
const IDENTIFYING_COUNT = 2;

/**
 * A3 · Rare drug in a small region, read from the regulator's per-region recall counts.
 *
 * Synthetic recalls are fed through the domain engine's `regionalRelease`, the projection the
 * regulator's workspace shows. Without suppression a region showing one or two affected units
 * narrows the patient down to a handful of people. The release hides cells under 5 records and,
 * when exactly one cell would be hidden, also hides the next smallest so the hidden count can't be
 * recovered by subtraction.
 */
export function smallRegion({ seed = 5 } = {}): AttackResult {
  const random = prng(seed);
  let nonEmptyCells = 0;
  let identifyingCells = 0;
  let suppressedCells = 0;
  let visibleSmallCells = 0;
  let recallsWithOneHiddenCell = 0;

  for (let recall = 0; recall < RECALLS; recall++) {
    const lotId = `lot-${recall}`;
    // 30% of recalls are rare drugs, dispensed to roughly 1 in 3,000 residents.
    const rarity = random() < 0.3 ? 0.002 : 0.05;
    const receipts: { lotId: string; region: number }[] = [];
    for (let region = 1; region <= REGIONS; region++) {
      const population = 500 + Math.floor(random() * 5000);
      let units = 0;
      // Each resident has a rarity/6 chance of having received the recalled lot.
      for (let person = 0; person < population; person++) if (random() < rarity / 6) units++;
      if (units === 0) continue;
      nonEmptyCells++;
      if (units <= IDENTIFYING_COUNT) identifyingCells++;
      for (let unit = 0; unit < units; unit++) receipts.push({ lotId, region });
    }

    const [release] = regionalRelease(receipts, [{ id: `recall-${recall}`, lotId }]);
    const hidden = release!.cells.filter((cell) => cell.suppressed);
    suppressedCells += hidden.length;
    visibleSmallCells += release!.cells.filter(
      (cell) => !cell.suppressed && (cell.records ?? 0) < 5,
    ).length;
    if (hidden.length === 1 && release!.cells.length > 1) recallsWithOneHiddenCell++;
  }

  const protectedRelease = visibleSmallCells === 0 && recallsWithOneHiddenCell === 0;
  const share = ((100 * identifyingCells) / nonEmptyCells).toFixed(1);
  return {
    id: "A3",
    name: "Rare drug in a small region",
    scenario:
      "A regulator-side analyst reads per-region recall counts and looks for regions where only one or two patients received the recalled lot.",
    outcome: protectedRelease ? "mitigated" : "leak",
    finding: protectedRelease
      ? `${identifyingCells} of ${nonEmptyCells} region cells (${share}%) would expose at most ${IDENTIFYING_COUNT} patients; regionalRelease hides every cell under 5 and never leaves a single hidden cell to recover by subtraction.`
      : `regionalRelease left ${visibleSmallCells} small cells visible and ${recallsWithOneHiddenCell} recalls with a lone hidden cell.`,
    metrics: {
      recalls: RECALLS,
      regionsPerRecall: REGIONS,
      nonEmptyCells,
      identifyingCellsWithoutSuppression: identifyingCells,
      suppressedCells,
      visibleCellsUnderFive: visibleSmallCells,
      recallsWithOneHiddenCell,
    },
  };
}
