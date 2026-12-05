/**
 * Builds the rows of the Documents screen (manufacturer, distributor, pharmacy) by joining the
 * documents referenced by lots, shipments and recalls with the files this user stored directly.
 */
import type { DocumentRecord, Workspace } from "@/lib/api/types";
import { formatDateMs } from "@/lib/format";
import type { IndexedDocument } from "@/lib/console/use-documents";

export interface DocumentRow {
  id: string;
  title: string;
  /** What the document belongs to: a lot, a shipment or a recall. */
  subject: string;
  record?: DocumentRecord;
}

/**
 * Lists what this organization's documents cover. The ledger's records give each one's name, digest
 * and CID, and lots, shipments and recalls say what it belongs to.
 */
export function documentRows(workspace: Workspace, index: IndexedDocument[]): DocumentRow[] {
  // Keyed by document id, so a file referenced twice is listed once, under its first mention.
  const rows = new Map<string, DocumentRow>();
  const knownRecords = [...workspace.documents, ...index];
  const recordOf = (id: string) => knownRecords.find((item) => item.id === id);
  const add = (id: string | null, title: string, subject: string) => {
    if (!id || rows.has(id)) return;
    rows.set(id, { id, title: recordOf(id)?.name ?? title, subject, record: recordOf(id) });
  };
  const lotName = (id: string) => {
    const lot = workspace.lots.find((item) => item.id === id);
    return lot ? `${lot.name} · lot ${lot.lotNumber}` : "Unknown lot";
  };
  // The lot list is network-wide, but a certificate only matters to the lots this org handles.
  const { orgId, role } = workspace.user;
  const overseesAll = role === "regulator" || role === "auditor";
  const handled = new Set(
    workspace.stocks.filter((stock) => stock.orgId === orgId).map((stock) => stock.lotId),
  );
  for (const lot of workspace.lots)
    if (overseesAll || lot.manufacturerId === orgId || handled.has(lot.id))
      add(lot.documentId, "Certificate of analysis", lotName(lot.id));
  for (const shipment of workspace.shipments)
    add(shipment.documentId, "Shipping manifest", lotName(shipment.lotId));
  for (const recall of workspace.recalls)
    add(recall.documentId, "Recall notice", lotName(recall.lotId));
  for (const item of index) add(item.id, item.name, `Stored ${formatDateMs(item.uploadedAt)}`);
  for (const item of workspace.documents) add(item.id, item.name, "Supporting document");
  return [...rows.values()];
}
