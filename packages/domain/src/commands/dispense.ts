import { FIELD } from "../crypto.ts";
import { fail } from "../errors.ts";
import { pendingKey, stockKey } from "../keys.ts";
import { liveLot, loadStock } from "../lookups.ts";
import type { DispenseReceipt, Organization, PendingLeaf, Permit } from "../model.ts";
import { adjust } from "../stock.ts";
import { FIELD_DECIMAL, quantity, requireRole, type Payload } from "../validation.ts";
import type { CommandContext, CommandResult } from "./context.ts";
import { opensPermit } from "./permits.ts";

const MAX_BATCH = 50;

export async function dispense(context: CommandContext): Promise<CommandResult> {
  requireRole(context.actor, "pharmacy");
  return { receipt: await dispenseOne(context, context.payload, context.requestId) };
}

/**
 * Several fills in one transaction. Fills share the working state, so later items see earlier
 * ones (permit balances, stock), and any failing item aborts the whole batch with no writes.
 */
export async function dispenseBatch(context: CommandContext): Promise<CommandResult> {
  requireRole(context.actor, "pharmacy");
  const items = context.payload.items;
  fail(
    Array.isArray(items) && items.length > 0 && items.length <= MAX_BATCH,
    "INVALID_BATCH",
    `A batch contains between 1 and ${MAX_BATCH} fills.`,
  );
  const receipts: DispenseReceipt[] = [];
  for (let i = 0; i < items.length; i++) {
    try {
      receipts.push(await dispenseOne(context, asPayload(items[i]), `${context.requestId}_${i}`));
    } catch (error) {
      if (error instanceof Error) error.message = `Item ${i + 1}: ${error.message}`;
      throw error;
    }
  }
  return { receipts };
}

const asPayload = (item: unknown): Payload =>
  item !== null && typeof item === "object" ? (item as Payload) : {};

/**
 * One fill against a permit. The patient's one-time code is a Poseidon commitment, recorded once
 * (`used:`) with no identity. It waits under its own key until `seal` folds it into the lot's tree,
 * so fills write nothing shared and concurrent fills on one lot can't conflict.
 */
async function dispenseOne(
  { tx, actor, now }: CommandContext,
  p: Payload,
  id: string,
): Promise<DispenseReceipt> {
  const lot = await liveLot(tx, p.lotId, now);
  const units = quantity(p.quantity);
  const permit = await tx.get<Permit>(`permit:${p.permitId}`);
  fail(permit, "PERMIT_NOT_FOUND", "Prescription permit not found.");
  fail(permit.expiry > now, "PERMIT_EXPIRED", "Prescription has expired.");
  fail(
    permit.code === lot.code && permit.namespace === lot.namespace,
    "WRONG_PRODUCT",
    "The shelf pack does not match the prescription.",
  );
  fail(
    opensPermit(p.permitSecret, permit),
    "INVALID_CREDENTIAL",
    "Prescription credential is invalid.",
  );
  fail(
    !permit.boundOrgId || permit.boundOrgId === actor.orgId,
    "PHARMACY_BINDING",
    "This prescription is bound to another pharmacy. Transfer it first.",
  );
  fail(
    BigInt(permit.balance) >= units,
    "PERMIT_EXHAUSTED",
    "Quantity exceeds the prescription balance.",
  );
  const commitmentText = String(p.commitment);
  fail(
    FIELD_DECIMAL.test(commitmentText) &&
      BigInt(commitmentText) > 0n &&
      BigInt(commitmentText) < FIELD,
    "INVALID_COMMITMENT",
    "The one-time code is invalid.",
  );
  fail(
    !(await tx.get(`used:${commitmentText}`)),
    "COMMITMENT_REUSED",
    "This one-time code was already used.",
    409,
  );
  const stock = await loadStock(tx, lot.id, actor.orgId);
  fail(BigInt(stock.inbound) > 0n, "LOT_NOT_RECEIVED", "Your pharmacy has not accepted this lot.");
  adjust(stock, "available", -units);
  adjust(stock, "dispensed", units);
  stock.fills++;
  // Closure: a pharmacy can never account for more units than it ever accepted.
  fail(
    BigInt(stock.dispensed) + BigInt(stock.returned) + BigInt(stock.shrinkage) <=
      BigInt(stock.inbound),
    "CLOSURE_VIOLATION",
    "Stock closure would be exceeded.",
  );
  permit.balance = (BigInt(permit.balance) - units).toString();
  permit.boundOrgId = actor.orgId;

  const organization = (await tx.get<Organization>(`org:${actor.orgId}`))!;
  const receipt: DispenseReceipt = {
    id,
    lotId: lot.id,
    orgId: actor.orgId,
    pharmacy: organization.name,
    region: organization.region,
    quantity: units.toString(),
    commitment: commitmentText,
    at: now,
  };
  const pending: PendingLeaf = { lotId: lot.id, commitment: commitmentText };
  tx.put(`permit:${permit.id}`, permit);
  tx.put(stockKey(lot.id, actor.orgId), stock);
  tx.put(`used:${commitmentText}`, { receiptId: id });
  tx.put(`receipt:${id}`, receipt);
  tx.put(pendingKey(lot.id, commitmentText), pending);
  tx.event("Dispensed", { receiptId: id, lotId: lot.id });
  return receipt;
}
