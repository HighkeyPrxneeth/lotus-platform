/** Loaders for records most commands need, each failing with a clear domain error when the record is missing. */
import { fail } from "./errors.ts";
import { stockKey } from "./keys.ts";
import type { ActorIdentity, LedgerDocument, Lot, Stock } from "./model.ts";
import type { WorkingState } from "./state.ts";
import { blankStock } from "./stock.ts";

export async function requireLot(state: WorkingState, id: unknown): Promise<Lot> {
  const lot = await state.get<Lot>(`lot:${id}`);
  fail(lot, "LOT_NOT_FOUND", "This lot is not registered.", 404);
  return lot;
}

/** A lot that may still be dispensed: neither recalled nor expired at `now`. */
export async function liveLot(state: WorkingState, id: unknown, now: number): Promise<Lot> {
  const lot = await requireLot(state, id);
  fail(!lot.recallId, "LOT_RECALLED", "This lot has been recalled. Dispensing is blocked.");
  fail(lot.expiry > now, "LOT_EXPIRED", "This lot has expired.");
  return lot;
}

/** An organization's stock of a lot, or an all-zero record if it has never held any. */
export async function loadStock(
  state: WorkingState,
  lotId: string,
  orgId: string | null,
): Promise<Stock> {
  return (await state.get<Stock>(stockKey(lotId, orgId))) || blankStock(lotId, orgId);
}

/** Optional supporting document; when given it must belong to the caller's organization. */
export async function ownedDocument(
  state: WorkingState,
  id: unknown,
  actor: ActorIdentity,
): Promise<LedgerDocument | null> {
  if (!id) return null;
  const document = await state.get<LedgerDocument>(`document:${id}`);
  fail(
    document && document.ownerOrgId === actor.orgId,
    "DOCUMENT_NOT_FOUND",
    "Upload a document belonging to your organization.",
  );
  return document;
}
