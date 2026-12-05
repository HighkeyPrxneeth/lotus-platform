/**
 * The kinds of stock loss (breakage, lost, destruction) and the helper that turns the ledger's
 * loss records into rows for the Losses screen (manufacturer, distributor, pharmacy).
 */
import type { StockAdjustment } from "@/lib/api/types";

/** `value` is written into the ledger's reason text, so it must stay exactly as is. */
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
 * Reads the ledger's reason text, "Kind: text" optionally followed by " Evidence <file name>
 * sha256:<digest>". Group 1 is the kind, group 2 the person's text; the evidence tail is dropped.
 * The `s` flag lets the text span several lines.
 */
const LEDGER_REASON = /^(Breakage|Lost|Destruction): (.*?)(?: Evidence .+ sha256:[0-9a-f]+)?$/s;

/**
 * The kind and the plain reason, or no kind and the whole text when it doesn't follow the format.
 */
function parseLedgerReason(text: string): { kind: string | null; reason: string } {
  const match = LEDGER_REASON.exec(text);
  if (!match) return { kind: null, reason: text };
  return { kind: match[1] ?? null, reason: match[2] ?? text };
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
    // An entry this user recorded is already complete, evidence link included.
    const mine = kept.find((entry) => entry.id === adjustment.id);
    if (mine) return mine;
    const { kind, reason } = parseLedgerReason(adjustment.reason);
    return { ...adjustment, kind, reason };
  });
}
