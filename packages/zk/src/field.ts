// Numbers the proof circuit works with. Every value inside the circuit is a field element: a whole
// number below one large prime, the BN254 scalar field order.

/** BN254 scalar field order: the circuit works modulo this prime. */
export const SNARK_SCALAR_FIELD =
  21888242871839275222246405745257275088548364400416034343698204186575808495617n;

export type FieldInput = bigint | number | string;

/**
 * A random field element, equally likely to be any value from 0 to the field order minus one. It
 * draws 254 random bits (the field order is just below 2^254) and draws again when the value is
 * too large, which happens about one time in four. Simply reducing a larger random number modulo
 * the order would make small values slightly more likely.
 */
export function randomFieldElement(): bigint {
  const bytes = new Uint8Array(32);
  while (true) {
    globalThis.crypto.getRandomValues(bytes);
    bytes[0]! &= 0x3f; // keep 254 of the 256 bits
    const value = BigInt(
      "0x" + [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join(""),
    );
    if (value < SNARK_SCALAR_FIELD) return value;
  }
}

/** The value as 0x and 64 hex digits (32 bytes). */
export const toHex32 = (value: FieldInput): string =>
  "0x" + BigInt(value).toString(16).padStart(64, "0");
