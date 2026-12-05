// Dispensing at the pharmacy counter: one fill (`dispense`) or several at once (`dispenseBatch`).
// Each fill checks the lot, the permit, the patient's one-time code and the pharmacy's stock,
// then records the fill without saying who the patient is.
import { FIELD } from "../crypto.ts";
import { fail } from "../errors.ts";
import { pendingKey, stockKey } from "../keys.ts";
import { liveLot, loadStock } from "../lookups.ts";
import type {
  ActorIdentity,
  DispenseReceipt,
  Lot,
  Organization,
  PendingLeaf,
  Permit,
  Stock,
} from "../model.ts";
import type { WorkingState } from "../state.ts";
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
      // "Item 2: …" tells the counter screen which row of the batch to highlight.
      if (error instanceof Error) error.message = `Item ${i + 1}: ${error.message}`;
      throw error;
    }
  }
  return { receipts };
}

/** A batch item that isn't an object is read as an empty one, so its checks fail normally. */
const asPayload = (item: unknown): Payload =>
  item !== null && typeof item === "object" ? (item as Payload) : {};

/**
 * One fill against a permit. The patient's one-time code is a commitment,
 * Poseidon(secret, Poseidon(secret, index)), made from the patient's secret and a counter. It is
 * recorded once (`used:`) with no identity, and waits under its own key until `seal` folds it into
 * the lot's tree, so fills write nothing shared and concurrent fills on one lot can't conflict.
 */
async function dispenseOne(
  { state, actor, now }: CommandContext,
  payload: Payload,
  receiptId: string,
): Promise<DispenseReceipt> {
  const lot = await liveLot(state, payload.lotId, now);
  const units = quantity(payload.quantity);
  const permit = await requireFillablePermit(state, payload, lot, actor, units, now);
  const commitment = await requireUnusedCommitment(state, payload.commitment);
  const stock = await takeFromPharmacyStock(state, lot, actor, units);
  permit.balance = (BigInt(permit.balance) - units).toString();
  // The first fill binds the permit to this pharmacy; moving it later needs transferPermit.
  permit.boundOrgId = actor.orgId;

  const organization = (await state.get<Organization>(`org:${actor.orgId}`))!;
  const receipt: DispenseReceipt = {
    id: receiptId,
    lotId: lot.id,
    orgId: actor.orgId,
    pharmacy: organization.name,
    region: organization.region,
    quantity: units.toString(),
    commitment,
    at: now,
  };
  const pending: PendingLeaf = { lotId: lot.id, commitment };
  state.put(`permit:${permit.id}`, permit);
  state.put(stockKey(lot.id, actor.orgId), stock);
  state.put(`used:${commitment}`, { receiptId });
  state.put(`receipt:${receiptId}`, receipt);
  state.put(pendingKey(lot.id, commitment), pending);
  state.event("Dispensed", { receiptId, lotId: lot.id });
  return receipt;
}

/**
 * The permit named in the payload, checked for this fill: it exists, is still valid, is for this
 * product, the patient's secret opens it, it isn't bound to another pharmacy, and its balance
 * covers `units`.
 */
async function requireFillablePermit(
  state: WorkingState,
  payload: Payload,
  lot: Lot,
  actor: ActorIdentity,
  units: bigint,
  now: number,
): Promise<Permit> {
  const permit = await state.get<Permit>(`permit:${payload.permitId}`);
  fail(permit, "PERMIT_NOT_FOUND", "Prescription permit not found.");
  fail(permit.expiry > now, "PERMIT_EXPIRED", "Prescription has expired.");
  fail(
    permit.code === lot.code && permit.namespace === lot.namespace,
    "WRONG_PRODUCT",
    "The shelf pack does not match the prescription.",
  );
  fail(
    opensPermit(payload.permitSecret, permit),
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
  return permit;
}

/**
 * The one-time code as a decimal string. It must be a nonzero number below the BN254 field order
 * (the circuit works only with numbers below it, see crypto.ts), and never used before.
 */
async function requireUnusedCommitment(state: WorkingState, value: unknown): Promise<string> {
  const commitment = String(value);
  fail(
    FIELD_DECIMAL.test(commitment) && BigInt(commitment) > 0n && BigInt(commitment) < FIELD,
    "INVALID_COMMITMENT",
    "The one-time code is invalid.",
  );
  fail(
    !(await state.get(`used:${commitment}`)),
    "COMMITMENT_REUSED",
    "This one-time code was already used.",
    409,
  );
  return commitment;
}

/** Moves `units` from the pharmacy's available stock to dispensed, within stock closure. */
async function takeFromPharmacyStock(
  state: WorkingState,
  lot: Lot,
  actor: ActorIdentity,
  units: bigint,
): Promise<Stock> {
  const stock = await loadStock(state, lot.id, actor.orgId);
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
  return stock;
}
