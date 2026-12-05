// Turns the answer from the public pack check (or its failure) into one of a few outcomes that the
// verify page knows how to show.
import { isApiError } from "@/lib/api/client";
import type { PublicLot, VerifyResult } from "@/lib/api/types";
import { nowSeconds } from "@/lib/format";

/** Every way a pack check can end. Each one has its own color, icon and wording. */
export type VerifyOutcome =
  "registered" | "expired" | "recalled" | "not-found" | "offline" | "unknown";

/** Recall outranks expiry: a recalled lot needs action even after it expires. */
export function lotOutcome(
  lot: PublicLot,
  now = nowSeconds(),
): "registered" | "expired" | "recalled" {
  if (lot.recallId) return "recalled";
  if (lot.expiry <= now) return "expired";
  return "registered";
}

/**
 * The outcome for a whole check, or null while there is no answer yet. One code can match several
 * lots: any recalled match makes it "recalled", and it is "expired" only when every match is.
 */
export function verifyOutcome(
  result: VerifyResult | undefined,
  error: unknown,
  now = nowSeconds(),
): VerifyOutcome | null {
  if (error) {
    // The browser's own offline flag catches failures that did not surface as a network error.
    if (isApiError(error) && error.code === "NETWORK_ERROR") return "offline";
    if (typeof navigator !== "undefined" && navigator.onLine === false) return "offline";
    return "unknown";
  }
  if (!result) return null;
  if (!result.matches.length) return "not-found";
  const outcomes = result.matches.map((lot) => lotOutcome(lot, now));
  if (outcomes.includes("recalled")) return "recalled";
  if (outcomes.every((outcome) => outcome === "expired")) return "expired";
  return "registered";
}
