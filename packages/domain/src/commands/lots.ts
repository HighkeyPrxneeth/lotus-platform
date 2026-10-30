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
  tx,
  actor,
  payload: p,
  now,
}: CommandContext): Promise<CommandResult> {
  requireRole(actor, "manufacturer");
  const code = text(p.code, "Product code");
  const lotNumber = text(p.lotNumber, "Lot number", 80);
  const namespace = text(p.namespace || "NDC", "Code namespace", 30);
  const id = "0x" + contentHash(`${actor.orgId}\0${namespace}\0${code}\0${lotNumber}`);
  fail(
    !(await tx.get(`lot:${id}`)),
    "LOT_EXISTS",
    "This manufacturer already registered that product and lot.",
    409,
  );
  const units = quantity(p.quantity);
  const expiry = wholeNumber(p.expiry);
  fail(expiry > now, "LOT_EXPIRED", "Expiry must be in the future.");
  const certificate = await ownedDocument(tx, p.documentId, actor);
  const lot: Lot = {
    id,
    name: text(p.name, "Medicine name"),
    code,
    namespace,
    lotNumber,
    expiry,
    quantity: units.toString(),
    manufacturerId: actor.orgId,
    documentId: certificate?.id || null,
    registeredAt: now,
    dispensedUnits: "0",
    dispenseRecords: 0,
    reportCount: 0,
    severitySum: 0,
    safetySignal: false,
    currentSegment: 0,
  };
  tx.put(`lot:${id}`, lot);
  const stock = blankStock(id, actor.orgId);
  stock.available = units.toString();
  tx.put(stockKey(id, actor.orgId), stock);
  tx.event("LotRegistered", { lotId: id });
  return { lot };
}
