/**
 * Custody commands: moving stock between organizations (ship, then receive) and changing it in
 * place (shrinkage, quarantine). Every change goes through `adjust`, so no bucket goes negative.
 */
import { fail } from "../errors.ts";
import { stockKey } from "../keys.ts";
import { loadStock, ownedDocument, requireLot } from "../lookups.ts";
import type { ActorIdentity, Organization, Shipment, Stock, StockAdjustment } from "../model.ts";
import type { WorkingState } from "../state.ts";
import { adjust } from "../stock.ts";
import { quantity, requireRole, text } from "../validation.ts";
import type { CommandContext, CommandResult } from "./context.ts";

const STOCK_HOLDERS = ["manufacturer", "distributor", "pharmacy"] as const;

/**
 * First half of two-sided custody: units leave the sender's bucket and sit in `inTransit` until
 * the named recipient accepts or rejects them. Recalled or expired stock may only travel as a
 * return, which draws from quarantine first.
 */
export async function ship({
  state,
  actor,
  payload,
  requestId,
  now,
}: CommandContext): Promise<CommandResult> {
  requireRole(actor, ...STOCK_HOLDERS);
  const lot = await requireLot(state, payload.lotId);
  const toOrgId = await requireStockRecipient(state, payload.toOrgId, actor);
  const units = quantity(payload.quantity);
  const stock = await loadStock(state, lot.id, actor.orgId);
  const isReturn = payload.kind === "return";
  fail(
    !lot.recallId || isReturn,
    "LOT_RECALLED",
    "Recalled stock can move only through the return workflow.",
  );
  fail(
    lot.expiry > now || isReturn,
    "LOT_EXPIRED",
    "Expired stock can move only through the return workflow.",
  );
  // A return takes from quarantine when quarantine holds enough; anything else takes from
  // available stock.
  const bucket = isReturn && BigInt(stock.quarantine) >= units ? "quarantine" : "available";
  takeIntoTransit(stock, bucket, units, actor);
  const manifest = await ownedDocument(state, payload.documentId, actor);
  const shipment: Shipment = {
    id: requestId,
    lotId: lot.id,
    fromOrgId: actor.orgId,
    toOrgId,
    quantity: units.toString(),
    status: "pending",
    kind: isReturn ? "return" : "shipment",
    sourceBucket: bucket,
    documentId: manifest?.id || null,
    createdAt: now,
    reason: payload.reason ? text(payload.reason, "Reason", 500) : "",
  };
  state.put(stockKey(lot.id, actor.orgId), stock);
  state.put(`shipment:${shipment.id}`, shipment);
  state.event("ShipmentCreated", { shipmentId: shipment.id, lotId: lot.id });
  return { shipment };
}

/** The recipient must be another active organization that holds stock. Returns its id. */
async function requireStockRecipient(
  state: WorkingState,
  toOrgId: unknown,
  actor: ActorIdentity,
): Promise<string> {
  const recipient = await state.get<Organization>(`org:${toOrgId}`);
  fail(
    typeof toOrgId === "string" &&
      recipient?.active &&
      (STOCK_HOLDERS as readonly string[]).includes(recipient.type) &&
      recipient.id !== actor.orgId,
    "INVALID_RECIPIENT",
    "Choose a different approved stock recipient.",
  );
  return toOrgId;
}

/**
 * Moves the sender's units from `bucket` into transit. A pharmacy also counts them as returned:
 * stock closure (see dispense.ts) weighs everything that left the pharmacy against what it took in.
 */
function takeIntoTransit(
  stock: Stock,
  bucket: "available" | "quarantine",
  units: bigint,
  actor: ActorIdentity,
): void {
  adjust(stock, bucket, -units);
  adjust(stock, "inTransit", units);
  if (actor.role === "pharmacy") adjust(stock, "returned", units);
}

/**
 * Second half of custody. Accepting credits the recipient (quarantine for returns and for lots
 * that were recalled or expired meanwhile); rejecting restores the sender's source bucket.
 * Pharmacies track `inbound` and `returned` so dispensing can enforce stock closure.
 */
export async function receive({
  state,
  actor,
  payload,
  now,
}: CommandContext): Promise<CommandResult> {
  requireRole(actor, ...STOCK_HOLDERS);
  const shipment = await state.get<Shipment>(`shipment:${payload.shipmentId}`);
  fail(shipment, "NOT_FOUND", "Shipment not found.", 404);
  fail(
    shipment.toOrgId === actor.orgId,
    "FORBIDDEN",
    "Only the named recipient can resolve this shipment.",
    403,
  );
  fail(shipment.status === "pending", "SHIPMENT_RESOLVED", "Shipment was already resolved.", 409);
  fail(
    payload.action === "accept" || payload.action === "reject",
    "INVALID_INPUT",
    "Choose accept or reject.",
  );
  const units = quantity(shipment.quantity);
  const senderStock = await loadStock(state, shipment.lotId, shipment.fromOrgId);
  const recipientStock = await loadStock(state, shipment.lotId, shipment.toOrgId);
  const lot = await requireLot(state, shipment.lotId);
  adjust(senderStock, "inTransit", -units);
  if (payload.action === "accept") {
    // Anything that must not be sold again goes straight into quarantine.
    const mustQuarantine = shipment.kind === "return" || Boolean(lot.recallId) || lot.expiry <= now;
    adjust(recipientStock, mustQuarantine ? "quarantine" : "available", units);
    const recipient = (await state.get<Organization>(`org:${shipment.toOrgId}`))!;
    if (recipient.type === "pharmacy") adjust(recipientStock, "inbound", units);
  } else {
    adjust(senderStock, shipment.sourceBucket, units);
    // The units are back with the sender, so a pharmacy no longer counts them as returned.
    const sender = (await state.get<Organization>(`org:${shipment.fromOrgId}`))!;
    if (sender.type === "pharmacy") adjust(senderStock, "returned", -units);
  }
  shipment.status = payload.action === "accept" ? "accepted" : "rejected";
  shipment.resolvedAt = now;
  shipment.resolution = payload.reason ? text(payload.reason, "Reason", 500) : "";
  state.put(stockKey(shipment.lotId, shipment.fromOrgId), senderStock);
  state.put(stockKey(shipment.lotId, shipment.toOrgId), recipientStock);
  state.put(`shipment:${shipment.id}`, shipment);
  state.event("ShipmentResolved", { shipmentId: shipment.id, status: shipment.status });
  return { shipment };
}

/** Writes off lost or damaged units with a documented reason. */
export async function shrinkage({
  state,
  actor,
  payload,
  now,
  requestId,
}: CommandContext): Promise<CommandResult> {
  requireRole(actor, "pharmacy", "manufacturer", "distributor");
  const lot = await requireLot(state, payload.lotId);
  const stock = await loadStock(state, lot.id, actor.orgId);
  const units = quantity(payload.quantity);
  const bucket = payload.bucket === "quarantine" ? "quarantine" : "available";
  adjust(stock, bucket, -units);
  adjust(stock, "shrinkage", units);
  const reason = text(payload.reason, "Documented reason", 500);
  state.put(stockKey(lot.id, actor.orgId), stock);
  const adjustment: StockAdjustment = {
    id: requestId,
    lotId: lot.id,
    orgId: actor.orgId,
    quantity: units.toString(),
    bucket,
    reason,
    at: now,
  };
  state.put(`adjustment:${requestId}`, adjustment);
  state.event("ShrinkageRecorded", { lotId: lot.id, quantity: units.toString() });
  return { stock };
}

/**
 * Moves units from available stock into quarantine, where they can't be dispensed or shipped
 * onward: they leave only as a return or a write-off.
 */
export async function quarantine({
  state,
  actor,
  payload,
}: CommandContext): Promise<CommandResult> {
  requireRole(actor, "pharmacy", "manufacturer", "distributor");
  const lot = await requireLot(state, payload.lotId);
  const stock = await loadStock(state, lot.id, actor.orgId);
  const units = quantity(payload.quantity);
  adjust(stock, "available", -units);
  adjust(stock, "quarantine", units);
  state.put(stockKey(lot.id, actor.orgId), stock);
  state.event("StockQuarantined", { lotId: lot.id, quantity: units.toString() });
  return { stock };
}
