/**
 * Numbers the proof circuit works with. Every value inside the circuit is a field element: a whole
 * number below one large prime, the BN254 scalar field order.
 */

/** BN254 scalar field order: the circuit works modulo this prime. */
export const SNARK_SCALAR_FIELD =
  21888242871839275222246405745257275088548364400416034343698204186575808495617n;

export type FieldInput = bigint | number | string;

/**
 * A random field element. It is 31 random bytes, so always below the field order (which needs
 * just under 32 bytes); it never takes values of 2^248 or more.
 */
export function randomFieldElement(): bigint {
  const bytes = new Uint8Array(31);
  globalThis.crypto.getRandomValues(bytes);
  return BigInt("0x" + [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join(""));
}

/** The value as 0x and 64 hex digits (32 bytes). */
export const toHex32 = (value: FieldInput): string =>
  "0x" + BigInt(value).toString(16).padStart(64, "0");
