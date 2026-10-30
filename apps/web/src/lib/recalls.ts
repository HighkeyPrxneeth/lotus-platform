import type { ImportBatch, Lot, Recall, Report } from "./api/types";

export interface AffectedStock {
  registered: bigint;
  dispensed: bigint;
  /** Registered units with no dispense record: anywhere in the chain, returned or lost. */
  undispensed: bigint;
  /** Dispense events frozen when the recall was issued. One person can have several. */
  records: number;
}

export function affectedStock(lot: Lot, recall: Recall): AffectedStock {
  const registered = BigInt(lot.quantity);
  const dispensed = BigInt(lot.dispensedUnits);
  return {
    registered,
    dispensed,
    undispensed: registered - dispensed,
    records: recall.cutoffRecords,
  };
}

export type ProvenanceKind = "signal" | "imported" | "manual";

export interface Provenance {
  kind: ProvenanceKind;
  label: string;
  detail: string;
  /** The official notice this recall's document was verified against, when there is one. */
  notice?: string;
}

/**
 * Where a recall came from. An imported notice is recognised by comparing the attached document's
 * digest with the digests of imported source records, so it can't be claimed by a label alone.
 */
export function recallProvenance(
  recall: Pick<Recall, "fromSignal" | "documentId">,
  documentDigest: string | undefined,
  batches: readonly ImportBatch[],
): Provenance {
  const imported =
    documentDigest &&
    batches.flatMap((b) => b.items).find((item) => item.sourceDigest === documentDigest);
  const notice = imported ? imported.source.recall_number || "Source notice" : undefined;
  if (recall.fromSignal)
    return {
      kind: "signal",
      label: "Patient safety signal",
      detail: "Issued after anonymous side-effect reports crossed the review threshold.",
      notice,
    };
  if (imported)
    return {
      kind: "imported",
      label: "Imported notice",
      detail: `Issued from official notice ${notice}. The attached copy matches the imported source digest.`,
      notice,
    };
  return {
    kind: "manual",
    label: "Manual action",
    detail: recall.documentId
      ? "Issued by the safety authority with a supporting document."
      : "Issued by the safety authority without an attached document.",
  };
}

export const reportsFor = (reports: readonly Report[], lotId: string) =>
  reports.filter((report) => report.lotId === lotId);

/** Mean of 1–5 severities, or null without reports. */
export function averageSeverity(lot: Pick<Lot, "reportCount" | "severitySum">): number | null {
  return lot.reportCount > 0 ? lot.severitySum / lot.reportCount : null;
}
