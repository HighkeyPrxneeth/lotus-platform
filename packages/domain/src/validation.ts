import { fail } from "./errors.ts";
import type { ActorIdentity, ActorRole } from "./model.ts";

/** Command payloads arrive as parsed JSON, so every field is validated before use. */
export type Payload = Readonly<Record<string, unknown>>;

export const HEX_DIGEST = /^[a-f0-9]{64}$/;
export const HEX_BYTES32 = /^0x[a-fA-F0-9]{64}$/;
export const FIELD_DECIMAL = /^[0-9]{1,78}$/;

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

export const requireRole = (actor: ActorIdentity, ...roles: ActorRole[]): void =>
  fail(
    roles.includes(actor.role),
    "FORBIDDEN",
    "Your workspace does not allow this operation.",
    403,
  );
