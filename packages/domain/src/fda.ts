/**
 * Helpers for openFDA drug enforcement records.
 *
 * `code_info` is free text such as "Lot #: 22A123, Exp 12/24; Lot 22A124". Lot numbers are pulled
 * out of it so a real recall can be replayed against exactly those lots.
 */
const LOT_PATTERN =
  /\blot\s*(?:#|no\.?|number|numbers|nos\.?)?\s*[:#.]?\s*([A-Z0-9][A-Z0-9-]{2,})/gi;
const NOT_LOT_NUMBERS = ["EXP", "EXPIRY", "NUMBER", "NUMBERS"];

export function parseLotNumbers(codeInfo: unknown = "", max = 5): string[] {
  const lots: string[] = [];
  for (const match of String(codeInfo).matchAll(LOT_PATTERN)) {
    const lot = (match[1] ?? "").replace(/-+$/, "").toUpperCase();
    if (!/\d/.test(lot) || NOT_LOT_NUMBERS.includes(lot)) continue;
    if (!lots.includes(lot)) lots.push(lot);
    if (lots.length >= max) break;
  }
  return lots;
}

export const CLASSIFICATION = { "Class I": 1, "Class II": 2, "Class III": 3 } as const;

export interface EnforcementEvent {
  recall_number: string;
  product_ndc?: string[];
}

/** NDC to register replayed lots under: the event's own product NDC when openFDA provides one. */
export const eventNdc = (event: EnforcementEvent): string =>
  (event.product_ndc && event.product_ndc[0]) || `FDA-${event.recall_number}`;
