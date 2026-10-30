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

export function verifyOutcome(
  result: VerifyResult | undefined,
  error: unknown,
  now = nowSeconds(),
): VerifyOutcome | null {
  if (error) {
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
