import type { StockAdjustment } from "@/lib/api/types";

export const lossKinds = [
  { value: "Breakage", label: "Breakage", description: "Damaged or spoiled in your care" },
  { value: "Lost", label: "Lost or missing", description: "Units you can’t account for" },
  { value: "Destruction", label: "Destruction", description: "Documented, witnessed disposal" },
] as const;

export type LossKind = (typeof lossKinds)[number]["value"];

export interface LossEntry {
  id: string;
  lotId: string;
  quantity: string;
  bucket: "available" | "quarantine";
  kind: string | null;
  reason: string;
  /** Unix seconds, from the ledger commit. */
  at: number;
  evidence?: { id: string; name: string; digest: string };
}

/**
 * Every entry the ledger holds for this organization, with the evidence link this user kept. The
 * ledger's reason reads "Kind: text Evidence name sha256:digest", which colleagues' entries rely on.
 */
export function lossEntries(
  adjustments: readonly StockAdjustment[],
  kept: readonly LossEntry[],
): LossEntry[] {
  return adjustments.map((adjustment) => {
    const mine = kept.find((entry) => entry.id === adjustment.id);
    if (mine) return mine;
    const [, kind = null, reason = adjustment.reason] =
      /^(Breakage|Lost|Destruction): (.*?)(?: Evidence .+ sha256:[0-9a-f]+)?$/s.exec(
        adjustment.reason,
      ) ?? [];
    return { ...adjustment, kind, reason };
  });
}
