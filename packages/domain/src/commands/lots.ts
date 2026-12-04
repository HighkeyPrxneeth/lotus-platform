/** The registerLot command: a manufacturer puts a new batch of medicine on the ledger. */
import { fail } from "../errors.ts";
import { contentHash, stockKey } from "../keys.ts";
import { ownedDocument } from "../lookups.ts";
import type { Lot } from "../model.ts";
import { blankStock } from "../stock.ts";
import { quantity, requireRole, text, wholeNumber } from "../validation.ts";
import type { CommandContext, CommandResult } from "./context.ts";

/**
 * Registers a lot and places its full quantity in the manufacturer's available stock. The lot id
 * is derived from (manufacturer, namespace, code, lot number), so the same physical lot can be
 * issued only once per manufacturer.
 */
export async function registerLot({
  state,
  actor,
  payload,
  now,
}: CommandContext): Promise<CommandResult> {
  requireRole(actor, "manufacturer");
  const code = text(payload.code, "Product code");
  const lotNumber = text(payload.lotNumber, "Lot number", 80);
  const namespace = text(payload.namespace || "NDC", "Code namespace", 30);
  // The "\0" separators keep the parts apart, so ("AB", "C") and ("A", "BC") get different ids.
  const id = "0x" + contentHash(`${actor.orgId}\0${namespace}\0${code}\0${lotNumber}`);
  fail(
    !(await state.get(`lot:${id}`)),
    "LOT_EXISTS",
    "This manufacturer already registered that product and lot.",
    409,
  );
  const units = quantity(payload.quantity);
  const expiry = wholeNumber(payload.expiry);
  fail(expiry > now, "LOT_EXPIRED", "Expiry must be in the future.");
  const certificate = await ownedDocument(state, payload.documentId, actor);
  const lot: Lot = {
    id,
    name: text(payload.name, "Medicine name"),
    code,
    namespace,
    lotNumber,
    expiry,
    quantity: units.toString(),
    manufacturerId: actor.orgId,
    documentId: certificate?.id || null,
    registeredAt: now,
    reportCount: 0,
    severitySum: 0,
    safetySignal: false,
    currentSegment: 0,
  };
  state.put(`lot:${id}`, lot);
  const stock = blankStock(id, actor.orgId);
  stock.available = units.toString();
  state.put(stockKey(id, actor.orgId), stock);
  state.event("LotRegistered", { lotId: id });
  return { lot };
}
