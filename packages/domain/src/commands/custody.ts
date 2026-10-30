import { fail } from "../errors.ts";
import { stockKey } from "../keys.ts";
import { loadStock, ownedDocument, requireLot } from "../lookups.ts";
import type { Organization, Shipment, StockAdjustment } from "../model.ts";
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
  tx,
  actor,
  payload: p,
  requestId,
  now,
}: CommandContext): Promise<CommandResult> {
  requireRole(actor, ...STOCK_HOLDERS);
  const lot = await requireLot(tx, p.lotId);
  const recipient = await tx.get<Organization>(`org:${p.toOrgId}`);
  fail(
    typeof p.toOrgId === "string" &&
      recipient?.active &&
      (STOCK_HOLDERS as readonly string[]).includes(recipient.type) &&
      recipient.id !== actor.orgId,
    "INVALID_RECIPIENT",
    "Choose a different approved stock recipient.",
  );
  const units = quantity(p.quantity);
  const stock = await loadStock(tx, lot.id, actor.orgId);
  const isReturn = p.kind === "return";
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
  const bucket = isReturn && BigInt(stock.quarantine) >= units ? "quarantine" : "available";
  adjust(stock, bucket, -units);
  adjust(stock, "inTransit", units);
  if (actor.role === "pharmacy") adjust(stock, "returned", units);
  const manifest = await ownedDocument(tx, p.documentId, actor);
  const shipment: Shipment = {
    id: requestId,
    lotId: lot.id,
    fromOrgId: actor.orgId,
    toOrgId: p.toOrgId,
    quantity: units.toString(),
    status: "pending",
    kind: isReturn ? "return" : "shipment",
    sourceBucket: bucket,
    documentId: manifest?.id || null,
    createdAt: now,
    reason: p.reason ? text(p.reason, "Reason", 500) : "",
  };
  tx.put(stockKey(lot.id, actor.orgId), stock);
  tx.put(`shipment:${shipment.id}`, shipment);
  tx.event("ShipmentCreated", { shipmentId: shipment.id, lotId: lot.id });
  return { shipment };
}

/**
 * Second half of custody. Accepting credits the recipient (quarantine for returns and for lots
 * that were recalled or expired meanwhile); rejecting restores the sender's source bucket.
 * Pharmacies track `inbound` and `returned` so dispensing can enforce stock closure.
 */
export async function receive({
  tx,
  actor,
  payload: p,
  now,
}: CommandContext): Promise<CommandResult> {
  requireRole(actor, ...STOCK_HOLDERS);
  const shipment = await tx.get<Shipment>(`shipment:${p.shipmentId}`);
  fail(shipment, "NOT_FOUND", "Shipment not found.", 404);
  fail(
    shipment.toOrgId === actor.orgId,
    "FORBIDDEN",
    "Only the named recipient can resolve this shipment.",
    403,
  );
  fail(shipment.status === "pending", "SHIPMENT_RESOLVED", "Shipment was already resolved.", 409);
  fail(p.action === "accept" || p.action === "reject", "INVALID_INPUT", "Choose accept or reject.");
  const units = quantity(shipment.quantity);
  const sender = await loadStock(tx, shipment.lotId, shipment.fromOrgId);
  const recipient = await loadStock(tx, shipment.lotId, shipment.toOrgId);
  const lot = await requireLot(tx, shipment.lotId);
  adjust(sender, "inTransit", -units);
  if (p.action === "accept") {
    const bucket =
      shipment.kind === "return" || lot.recallId || lot.expiry <= now ? "quarantine" : "available";
    adjust(recipient, bucket, units);
    if ((await tx.get<Organization>(`org:${shipment.toOrgId}`))!.type === "pharmacy")
      adjust(recipient, "inbound", units);
  } else {
    adjust(sender, shipment.sourceBucket, units);
    if ((await tx.get<Organization>(`org:${shipment.fromOrgId}`))!.type === "pharmacy")
      adjust(sender, "returned", -units);
  }
  shipment.status = p.action === "accept" ? "accepted" : "rejected";
  shipment.resolvedAt = now;
  shipment.resolution = p.reason ? text(p.reason, "Reason", 500) : "";
  tx.put(stockKey(shipment.lotId, shipment.fromOrgId), sender);
  tx.put(stockKey(shipment.lotId, shipment.toOrgId), recipient);
  tx.put(`shipment:${shipment.id}`, shipment);
  tx.event("ShipmentResolved", { shipmentId: shipment.id, status: shipment.status });
  return { shipment };
}

/** Writes off lost or damaged units with a documented reason. */
export async function shrinkage({
  tx,
  actor,
  payload: p,
  now,
  requestId,
}: CommandContext): Promise<CommandResult> {
  requireRole(actor, "pharmacy", "manufacturer", "distributor");
  const lot = await requireLot(tx, p.lotId);
  const stock = await loadStock(tx, lot.id, actor.orgId);
  const units = quantity(p.quantity);
  const bucket = p.bucket === "quarantine" ? "quarantine" : "available";
  adjust(stock, bucket, -units);
  adjust(stock, "shrinkage", units);
  const reason = text(p.reason, "Documented reason", 500);
  tx.put(stockKey(lot.id, actor.orgId), stock);
  const adjustment: StockAdjustment = {
    id: requestId,
    lotId: lot.id,
    orgId: actor.orgId,
    quantity: units.toString(),
    bucket,
    reason,
    at: now,
  };
  tx.put(`adjustment:${requestId}`, adjustment);
  tx.event("ShrinkageRecorded", { lotId: lot.id, quantity: units.toString() });
  return { stock };
}

export async function quarantine({
  tx,
  actor,
  payload: p,
}: CommandContext): Promise<CommandResult> {
  requireRole(actor, "pharmacy", "manufacturer", "distributor");
  const lot = await requireLot(tx, p.lotId);
  const stock = await loadStock(tx, lot.id, actor.orgId);
  const units = quantity(p.quantity);
  adjust(stock, "available", -units);
  adjust(stock, "quarantine", units);
  tx.put(stockKey(lot.id, actor.orgId), stock);
  tx.event("StockQuarantined", { lotId: lot.id, quantity: units.toString() });
  return { stock };
}
