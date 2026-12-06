// Helpers for openFDA drug enforcement records (public US recall data).
//
// `code_info` is free text such as "Lot #: 22A123, Exp 12/24; Lot 22A124". Lot numbers are pulled
// out of it so a real recall can be replayed against exactly those lots.

/**
 * Finds "lot" followed by a lot number, in any letter case. Piece by piece:
 *   \blot\s*                          the word "lot" and any spaces
 *   (?:#|no\.?|number|numbers|nos\.?)? an optional label: "#", "no", "no.", "number", "nos", …
 *   \s*[:#.]?\s*                      an optional ":", "#" or "." between spaces
 *   ([A-Z0-9][A-Z0-9-]{2,})           the lot number: a letter or digit, then 2 or more
 *                                     letters, digits or dashes
 */
const LOT_PATTERN =
  /\blot\s*(?:#|no\.?|number|numbers|nos\.?)?\s*[:#.]?\s*([A-Z0-9][A-Z0-9-]{2,})/gi;
/** Words the pattern can catch after "lot" that are not lot numbers. */
const NOT_LOT_NUMBERS = ["EXP", "EXPIRY", "NUMBER", "NUMBERS"];

/** Up to `max` distinct lot numbers from `code_info`, in the order they appear, upper-cased. */
export function parseLotNumbers(codeInfo: unknown = "", max = 5): string[] {
  const lots: string[] = [];
  for (const match of String(codeInfo).matchAll(LOT_PATTERN)) {
    // Trailing dashes belong to the punctuation around the number, not to the number.
    const lot = (match[1] ?? "").replace(/-+$/, "").toUpperCase();
    // A real lot number has at least one digit, which rules out ordinary words caught after "lot".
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

/**
 * NDC (National Drug Code) to register replayed lots under: the event's own product NDC when
 * openFDA provides one, otherwise a stand-in made from the recall number.
 */
export const eventNdc = (event: EnforcementEvent): string =>
  event.product_ndc?.[0] || `FDA-${event.recall_number}`;
