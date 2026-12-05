// Reading official recall notices for import: openFDA (the US Food and Drug Administration's public
// data service) files and saved lists, and explaining why a notice matched no registered lot.
import { parseLotNumbers } from "@lotus/domain/fda";
import type { FdaEvent, ImportBatch, ImportItem, Lot } from "@/lib/api/types";

/** Most source notices the API accepts in one import. */
const MAX_NOTICES = 100;

/** The list in a parsed file: its `events`, else its `results`, else the value itself. */
function noticeList(parsed: unknown): unknown {
  const wrapper = parsed as { events?: unknown; results?: unknown } | null;
  return wrapper?.events ?? wrapper?.results ?? parsed;
}

/** Accepts a JSON array, a saved `{ events }` file or an openFDA `{ results }` response. */
export function parseNotices(input: string): { events: FdaEvent[] } | { error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch {
    return { error: "This isn’t valid JSON. Check the text and try again." };
  }
  const list = noticeList(parsed);
  if (!Array.isArray(list) || list.some((event) => typeof event !== "object" || !event))
    return { error: "Expected a list of notices, or an openFDA response with `results`." };
  if (list.length === 0) return { error: "The file contains no notices." };
  if (list.length > MAX_NOTICES)
    return { error: `Import up to ${MAX_NOTICES} notices at a time. This has ${list.length}.` };
  return { events: list as FdaEvent[] };
}

/**
 * One notice per source digest, keeping its latest import (the freshest lot match). The API lists
 * batches newest first, so the first copy seen of each notice is the latest.
 */
export function latestNotices(batches: readonly ImportBatch[]): ImportItem[] {
  const seen = new Map<string, ImportItem>();
  for (const batch of batches) {
    for (const item of batch.items) {
      if (!seen.has(item.sourceDigest)) seen.set(item.sourceDigest, item);
    }
  }
  return [...seen.values()];
}

/**
 * The product codes (NDC, the US National Drug Code) a notice names: its own list, or else the
 * codes openFDA attached to it.
 */
export const noticeCodes = (notice: FdaEvent) =>
  notice.product_ndc?.length ? notice.product_ndc : (notice.openfda?.product_ndc ?? []);

/** The notice's recall number, the name it is known by. */
export const noticeTitle = (notice: FdaEvent) => notice.recall_number || "Source notice";

/** Why a notice stayed unresolved: the scope is never widened to fit, so this says what's missing. */
export function unresolvedReason(notice: FdaEvent, lots: readonly Lot[]): string {
  const codes = noticeCodes(notice);
  // Read every lot number the notice lists (the parser's default stops at five).
  const named = parseLotNumbers(notice.code_info ?? "", 1000);
  if (codes.length === 0) return "The notice gives no product code to match against.";
  if (named.length === 0) return "No lot numbers could be read from the notice’s code information.";
  const sameProduct = lots.filter((lot) => lot.namespace === "NDC" && codes.includes(lot.code));
  if (sameProduct.length === 0) return "No registered lot has this product code.";
  return `This product is registered, but none of its lots match ${named.join(", ")}. Other lots of the product stay out of scope.`;
}

/** The FDA's classification text and the recall class number LOTUS uses for it. */
const CLASSES: Record<string, 1 | 2 | 3> = { "Class I": 1, "Class II": 2, "Class III": 3 };

/** The recall class a notice gives, or undefined when it gives none the app knows. */
export const noticeClass = (notice: FdaEvent): 1 | 2 | 3 | undefined =>
  CLASSES[notice.classification ?? ""];
