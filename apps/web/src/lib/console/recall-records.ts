// Facts about a recall for the console: how much stock it affects, where it came from (its
// provenance) and the average severity of patient reports.
import type { ImportBatch, ImportItem, Lot, Recall } from "@/lib/api/types";

interface AffectedStock {
  registered: bigint;
  dispensed: bigint;
  /** Registered units with no dispense record: anywhere in the chain, returned or lost. */
  undispensed: bigint;
  /** Dispense events frozen when the recall was issued. One person can have several. */
  records: number;
}

/** The recalled lot's stock, split into units already dispensed and units still in the chain. */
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

/** The imported source record whose digest equals the attached document's, if there is one. */
function matchingImport(
  documentDigest: string | undefined,
  batches: readonly ImportBatch[],
): ImportItem | undefined {
  if (!documentDigest) return undefined;
  return batches
    .flatMap((batch) => batch.items)
    .find((item) => item.sourceDigest === documentDigest);
}

/**
 * Where a recall came from. An imported notice is recognized by comparing the attached document's
 * digest with the digests of imported source records, so it can't be claimed by a label alone.
 */
export function recallProvenance(
  recall: Pick<Recall, "fromSignal" | "documentId">,
  documentDigest: string | undefined,
  batches: readonly ImportBatch[],
): Provenance {
  const imported = matchingImport(documentDigest, batches);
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
      detail: `Issued from official notice ${notice}. The attached document's recorded digest matches the imported source.`,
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

/** Mean of 1–5 severities, or null without reports. */
export function averageSeverity(lot: Pick<Lot, "reportCount" | "severitySum">): number | null {
  return lot.reportCount > 0 ? lot.severitySum / lot.reportCount : null;
}
