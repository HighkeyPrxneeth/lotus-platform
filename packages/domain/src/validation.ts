// Checks for command payload fields. Each helper returns the cleaned value or throws a
// DomainError with a message the person at the screen can act on.
import { fail } from "./errors.ts";
import type { ActorIdentity, ActorRole } from "./model.ts";

/** Command payloads arrive as parsed JSON, so every field is validated before use. */
export type Payload = Readonly<Record<string, unknown>>;

/** A SHA-256 digest: 64 lowercase hex digits. */
export const HEX_DIGEST = /^[a-f0-9]{64}$/;
/** 32 bytes written as "0x" and 64 hex digits, the form of permit secrets and keccak256 hashes. */
export const HEX_BYTES32 = /^0x[a-fA-F0-9]{64}$/;
/**
 * A whole number written in its one plain form: "0", or up to 78 digits with no leading zero.
 * Commitments and nullifiers are used as ledger keys, so "0123" must not pass as a second spelling
 * of 123. The BN254 field order (see crypto.ts) has 77 digits, so callers still compare the value
 * with the field order itself.
 */
export const FIELD_DECIMAL = /^(0|[1-9][0-9]{0,77})$/;

/** Required text of at most `max` characters, returned without surrounding spaces. */
export function text(value: unknown, name: string, max = 180): string {
  fail(
    typeof value === "string" && value.trim().length > 0 && value.length <= max,
    "INVALID_INPUT",
    `${name} is required (maximum ${max} characters).`,
  );
  return value.trim();
}

/** Positive whole quantity in base units, at most 18 digits. */
export function quantity(value: unknown): bigint {
  const digits = String(value);
  fail(
    /^[1-9][0-9]{0,17}$/.test(digits),
    "INVALID_QUANTITY",
    "Enter a positive whole quantity in base units.",
  );
  return BigInt(digits);
}

/** Any whole number JavaScript can hold exactly (it may be zero or negative). */
export function wholeNumber(value: unknown): number {
  const parsed = Number(value);
  fail(Number.isSafeInteger(parsed), "INVALID_INPUT", "Invalid whole number.");
  return parsed;
}

/** A string that fully matches `pattern`. */
export const matches = (value: unknown, pattern: RegExp): value is string =>
  typeof value === "string" && pattern.test(value);

/** Optional identifier or label stored verbatim: absent (any falsy value) becomes null. */
export function optionalString(value: unknown, name: string): string | null {
  if (!value) return null;
  fail(typeof value === "string", "INVALID_INPUT", `${name} must be text.`);
  return value;
}

/** Refuses the command unless the caller has one of `roles`. */
export const requireRole = (actor: ActorIdentity, ...roles: ActorRole[]): void =>
  fail(
    roles.includes(actor.role),
    "FORBIDDEN",
    "Your workspace does not allow this operation.",
    403,
  );
