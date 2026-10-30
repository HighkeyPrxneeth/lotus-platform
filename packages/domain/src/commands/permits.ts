import { keccak256 } from "ethers";
import { fail } from "../errors.ts";
import type { Organization, Permit } from "../model.ts";
import { HEX_BYTES32, matches, quantity, requireRole, text, wholeNumber } from "../validation.ts";
import type { CommandContext, CommandResult } from "./context.ts";

/**
 * True when `secret` is the preimage of the permit's holder commitment. Only the patient holds the
 * secret (shown as a QR code at the counter), so a pharmacy can't act on a permit by itself.
 */
export const opensPermit = (secret: unknown, permit: Permit): boolean =>
  matches(secret, HEX_BYTES32) && keccak256(secret) === permit.holderCommit;

/**
 * A prescriber issues a permit for a product and quantity. It names no patient: only the
 * keccak256 commitment of a single-use secret, so permits are unlinkable to each other.
 */
export async function issuePermit({
  tx,
  actor,
  payload: p,
  requestId,
  now,
}: CommandContext): Promise<CommandResult> {
  requireRole(actor, "prescriber");
  const units = quantity(p.quantity);
  const expiry = wholeNumber(p.expiry);
  fail(expiry > now, "PERMIT_EXPIRED", "Permit validity must end in the future.");
  fail(matches(p.holderCommit, HEX_BYTES32), "INVALID_COMMITMENT", "Invalid holder credential.");
  const permit: Permit = {
    id: requestId,
    code: text(p.code, "Product code"),
    namespace: text(p.namespace || "NDC", "Namespace", 30),
    balance: units.toString(),
    quantity: units.toString(),
    expiry,
    prescriberId: actor.orgId,
    holderCommit: p.holderCommit.toLowerCase(),
    boundOrgId: null,
    createdAt: now,
  };
  tx.put(`permit:${permit.id}`, permit);
  tx.event("PermitIssued", { permitId: permit.id });
  return { permit };
}

/** Moves a permit's remaining balance to another pharmacy, with the patient's credential. */
export async function transferPermit({
  tx,
  actor,
  payload: p,
  now,
}: CommandContext): Promise<CommandResult> {
  requireRole(actor, "pharmacy");
  const permit = await tx.get<Permit>(`permit:${p.permitId}`);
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
    opensPermit(p.permitSecret, permit),
    "INVALID_CREDENTIAL",
    "Scan the patient’s prescription credential to approve this transfer.",
  );
  const target = await tx.get<Organization>(`org:${p.toOrgId}`);
  fail(
    target?.active && target.type === "pharmacy" && target.id !== actor.orgId,
    "INVALID_RECIPIENT",
    "Choose another approved pharmacy.",
  );
  permit.boundOrgId = target.id;
  tx.put(`permit:${permit.id}`, permit);
  tx.event("PermitTransferred", { permitId: permit.id });
  return { permit };
}
