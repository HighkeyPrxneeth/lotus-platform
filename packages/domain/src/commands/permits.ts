/**
 * Prescription permits: a prescriber issues one, and a pharmacy can hand it to another pharmacy.
 * Dispensing against a permit lives in dispense.ts.
 */
import { keccak256 } from "ethers";
import { fail } from "../errors.ts";
import type { Organization, Permit } from "../model.ts";
import { HEX_BYTES32, matches, quantity, requireRole, text, wholeNumber } from "../validation.ts";
import type { CommandContext, CommandResult } from "./context.ts";

/**
 * True when `secret` is the preimage of the permit's holder commitment, that is, when hashing
 * the secret with keccak256 gives `holderCommit`. Only the patient holds the secret (shown as a
 * QR code at the counter), so a pharmacy can't act on a permit by itself.
 *
 * keccak256 is enough here because only this plain code ever checks it. The patient's dispense
 * commitments use Poseidon instead, because those must be proven inside a zero-knowledge circuit.
 */
export const opensPermit = (secret: unknown, permit: Permit): boolean =>
  matches(secret, HEX_BYTES32) && keccak256(secret) === permit.holderCommit;

/**
 * A prescriber issues a permit for a product and quantity. It names no patient: only the
 * keccak256 commitment of a single-use secret, so permits are unlinkable to each other.
 */
export async function issuePermit({
  state,
  actor,
  payload,
  requestId,
  now,
}: CommandContext): Promise<CommandResult> {
  requireRole(actor, "prescriber");
  const units = quantity(payload.quantity);
  const expiry = wholeNumber(payload.expiry);
  fail(expiry > now, "PERMIT_EXPIRED", "Permit validity must end in the future.");
  fail(
    matches(payload.holderCommit, HEX_BYTES32),
    "INVALID_COMMITMENT",
    "Invalid holder credential.",
  );
  const permit: Permit = {
    id: requestId,
    code: text(payload.code, "Product code"),
    namespace: text(payload.namespace || "NDC", "Namespace", 30),
    balance: units.toString(),
    quantity: units.toString(),
    expiry,
    prescriberId: actor.orgId,
    // Lowercase, because keccak256 in opensPermit returns lowercase hex.
    holderCommit: payload.holderCommit.toLowerCase(),
    boundOrgId: null,
    createdAt: now,
  };
  state.put(`permit:${permit.id}`, permit);
  state.event("PermitIssued", { permitId: permit.id });
  return { permit };
}

/** Moves a permit's remaining balance to another pharmacy, with the patient's credential. */
export async function transferPermit({
  state,
  actor,
  payload,
  now,
}: CommandContext): Promise<CommandResult> {
  requireRole(actor, "pharmacy");
  const permit = await state.get<Permit>(`permit:${payload.permitId}`);
  fail(
    permit && permit.boundOrgId === actor.orgId,
    "FORBIDDEN",
    "Only the current pharmacy can transfer this permit.",
    403,
  );
  fail(
    permit.expiry > now && BigInt(permit.balance) > 0n,
    "PERMIT_EXHAUSTED",
    "This permit is expired or exhausted.",
  );
  fail(
    opensPermit(payload.permitSecret, permit),
    "INVALID_CREDENTIAL",
    "Scan the patient’s prescription credential to approve this transfer.",
  );
  const newPharmacy = await state.get<Organization>(`org:${payload.toOrgId}`);
  fail(
    newPharmacy?.active && newPharmacy.type === "pharmacy" && newPharmacy.id !== actor.orgId,
    "INVALID_RECIPIENT",
    "Choose another approved pharmacy.",
  );
  permit.boundOrgId = newPharmacy.id;
  state.put(`permit:${permit.id}`, permit);
  state.event("PermitTransferred", { permitId: permit.id });
  return { permit };
}
