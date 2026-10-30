import { fail } from "./errors.ts";
import { stockKey } from "./keys.ts";
import type { ActorIdentity, LedgerDocument, Lot, Stock } from "./model.ts";
import type { WorkingState } from "./state.ts";
import { blankStock } from "./stock.ts";

export async function requireLot(tx: WorkingState, id: unknown): Promise<Lot> {
  const lot = await tx.get<Lot>(`lot:${id}`);
  fail(lot, "LOT_NOT_FOUND", "This lot is not registered.", 404);
  return lot;
}

/** A lot that may still be dispensed: neither recalled nor expired at `now`. */
export async function liveLot(tx: WorkingState, id: unknown, now: number): Promise<Lot> {
  const lot = await requireLot(tx, id);
  fail(!lot.recallId, "LOT_RECALLED", "This lot has been recalled. Dispensing is blocked.");
  fail(lot.expiry > now, "LOT_EXPIRED", "This lot has expired.");
  return lot;
}

export async function loadStock(
  tx: WorkingState,
  lotId: string,
  orgId: string | null,
): Promise<Stock> {
  return (await tx.get<Stock>(stockKey(lotId, orgId))) || blankStock(lotId, orgId);
}

/** Optional supporting document; when given it must belong to the caller's organization. */
export async function ownedDocument(
  tx: WorkingState,
  id: unknown,
  actor: ActorIdentity,
): Promise<LedgerDocument | null> {
  if (!id) return null;
  const document = await tx.get<LedgerDocument>(`document:${id}`);
  fail(
    document && document.ownerOrgId === actor.orgId,
    "DOCUMENT_NOT_FOUND",
    "Upload a document belonging to your organization.",
  );
  return document;
}
