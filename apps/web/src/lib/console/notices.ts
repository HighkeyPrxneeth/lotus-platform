import { parseLotNumbers } from "@lotus/domain/fda";
import type { FdaEvent, ImportBatch, ImportItem, Lot } from "@/lib/api/types";

/** Most source notices the API accepts in one import. */
export const MAX_NOTICES = 100;

/** Accepts a JSON array, a saved `{ events }` file or an openFDA `{ results }` response. */
export function parseNotices(input: string): { events: FdaEvent[] } | { error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch {
    return { error: "This isn’t valid JSON. Check the text and try again." };
  }
  const list =
    (parsed as { events?: unknown })?.events ??
    (parsed as { results?: unknown })?.results ??
    parsed;
  if (!Array.isArray(list) || list.some((event) => typeof event !== "object" || !event))
    return { error: "Expected a list of notices, or an openFDA response with `results`." };
  if (list.length === 0) return { error: "The file contains no notices." };
  if (list.length > MAX_NOTICES)
    return { error: `Import up to ${MAX_NOTICES} notices at a time. This has ${list.length}.` };
  return { events: list as FdaEvent[] };
}

/** One notice per source digest, keeping its latest import (the freshest lot match). */
export function latestNotices(batches: readonly ImportBatch[]): ImportItem[] {
  const seen = new Map<string, ImportItem>();
  for (const batch of batches)
    for (const item of batch.items)
      if (!seen.has(item.sourceDigest)) seen.set(item.sourceDigest, item);
  return [...seen.values()];
}

export const noticeCodes = (notice: FdaEvent) =>
  notice.product_ndc?.length ? notice.product_ndc : (notice.openfda?.product_ndc ?? []);

export const noticeTitle = (notice: FdaEvent) => notice.recall_number || "Source notice";

/** Why a notice stayed unresolved: the scope is never widened to fit, so this says what's missing. */
export function unresolvedReason(notice: FdaEvent, lots: readonly Lot[]): string {
  const codes = noticeCodes(notice);
  const named = parseLotNumbers(notice.code_info ?? "", 1000);
  if (codes.length === 0) return "The notice gives no product code to match against.";
  if (named.length === 0) return "No lot numbers could be read from the notice’s code information.";
  const sameProduct = lots.filter((l) => l.namespace === "NDC" && codes.includes(l.code));
  if (sameProduct.length === 0) return "No registered lot has this product code.";
  return `This product is registered, but none of its lots match ${named.join(", ")}. Other lots of the product stay out of scope.`;
}

const CLASSES: Record<string, 1 | 2 | 3> = { "Class I": 1, "Class II": 2, "Class III": 3 };

export const noticeClass = (notice: FdaEvent): 1 | 2 | 3 | undefined =>
  CLASSES[notice.classification ?? ""];
