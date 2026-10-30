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
  kind: LossKind;
  reason: string;
  /** Unix seconds, from the ledger commit. */
  at: number;
  evidence?: { id: string; name: string; digest: string };
}
