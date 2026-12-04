/**
 * Reads drug recall notices (enforcement records) from openFDA, the US Food and Drug
 * Administration's public data service, and finds the lots on the ledger each notice names.
 */
import { DomainError } from "@lotus/domain";
import { parseLotNumbers } from "@lotus/domain/fda";
import type { Lot } from "../types.ts";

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

/** The 20 most recently reported recalls that are still ongoing. */
const ONGOING_RECALLS_URL =
  "https://api.fda.gov/drug/enforcement.json?search=status:%22Ongoing%22&limit=20&sort=report_date:desc";

/** FDA recall classes as numbers; Class I is the most serious. */
export const CLASSIFICATION: Record<string, number> = {
  "Class I": 1,
  "Class II": 2,
  "Class III": 3,
};

/**
 * The notice's NDC product codes (National Drug Code, the US identifier for a drug product),
 * from the record itself or, failing that, from openFDA's added `openfda` section.
 */
const productCodes = (event: EnforcementEvent | undefined): string[] =>
  event?.product_ndc || event?.openfda?.product_ndc || [];

/** Ledger lots of a product the notice names, whatever their lot number. */
export const sameProductLots = <L extends Lot>(lots: L[], event: EnforcementEvent | undefined) => {
  const codes = productCodes(event);
  return lots.filter((lot) => lot.namespace === "NDC" && codes.includes(lot.code));
};

/**
 * Lots the notice names exactly: same NDC product and a lot number the notice lists.
 * Recalls are only ever proposed for exact matches, never for a whole product.
 */
export const exactLots = <L extends Lot>(lots: L[], event: EnforcementEvent | undefined) => {
  // code_info is the notice's free text that lists the affected lot numbers.
  const named = parseLotNumbers(event?.code_info || "", 1000) as string[];
  return sameProductLots(lots, event).filter((lot) => named.includes(lot.lotNumber.toUpperCase()));
};

/**
 * Fetches the ongoing recalls. Each event's product codes are replaced by the ones in its
 * `openfda` section (or an empty list), so every event carries them in the same place.
 */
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
