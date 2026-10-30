import { DomainError } from "@lotus/domain";
import { parseLotNumbers } from "@lotus/domain/fda";
import type { Lot } from "../domain/types.ts";

/** An openFDA drug enforcement record; only the fields LOTUS matches on are typed. */
export interface EnforcementEvent {
  product_ndc?: string[];
  openfda?: { product_ndc?: string[] };
  code_info?: string;
  classification?: string;
  reason_for_recall?: string;
  recall_number?: string;
  [field: string]: unknown;
}

const ONGOING_RECALLS_URL =
  "https://api.fda.gov/drug/enforcement.json?search=status:%22Ongoing%22&limit=20&sort=report_date:desc";

export const CLASSIFICATION: Record<string, number> = {
  "Class I": 1,
  "Class II": 2,
  "Class III": 3,
};

export const productCodes = (event: EnforcementEvent | undefined): string[] =>
  event?.product_ndc || event?.openfda?.product_ndc || [];

/** Lots of the same NDC product, in any lot. */
export const sameProductLots = <L extends Lot>(lots: L[], event: EnforcementEvent | undefined) => {
  const codes = productCodes(event);
  return lots.filter((lot) => lot.namespace === "NDC" && codes.includes(lot.code));
};

/**
 * Lots the notice names exactly: same NDC product and a lot number the notice lists.
 * Recalls are only ever proposed for exact matches, never for a whole product.
 */
export const exactLots = <L extends Lot>(lots: L[], event: EnforcementEvent | undefined) => {
  const named = parseLotNumbers(event?.code_info || "", 1000) as string[];
  return sameProductLots(lots, event).filter((lot) => named.includes(lot.lotNumber.toUpperCase()));
};

export async function fetchOngoingRecalls() {
  const response = await fetch(ONGOING_RECALLS_URL, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok)
    throw new DomainError(
      "SOURCE_UNAVAILABLE",
      "Official recall source is unavailable. Import a saved source file instead.",
      503,
    );
  const source = (await response.json()) as { results: EnforcementEvent[] };
  return {
    source: "openFDA drug enforcement",
    fetchedAt: Date.now(),
    events: source.results.map((event) => ({
      ...event,
      product_ndc: event.openfda?.product_ndc || [],
    })),
  };
}
