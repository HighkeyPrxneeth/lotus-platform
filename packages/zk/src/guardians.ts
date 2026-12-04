/**
 * Guardian recovery: the patient secret is split 2-of-3 with Shamir secret sharing, so any two
 * shares recover it and one share alone reveals nothing.
 *
 * Default guardians are the patient's device, the pharmacy of record and the prescriber, but the
 * patient may swap either professional for a personal guardian (family member). That matters
 * because pharmacy + prescriber together already know who the patient is.
 */
import { combine, split } from "shamir-secret-sharing";
import { toHex32, type FieldInput } from "./field.ts";

/** Hex string (with or without 0x) to bytes, two hex digits per byte. */
function hexToBytes(hex: string): Uint8Array {
  const pairs = hex.replace(/^0x/, "").match(/.{2}/g) ?? [];
  return Uint8Array.from(pairs.map((pair) => parseInt(pair, 16)));
}

const bytesToHex = (bytes: Uint8Array): string =>
  "0x" + [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");

export interface SplitOptions {
  shares?: number;
  threshold?: number;
}

/** Splits the secret into `shares` hex strings, any `threshold` of which recover it. */
export async function splitSecret(
  secret: FieldInput,
  { shares = 3, threshold = 2 }: SplitOptions = {},
): Promise<string[]> {
  const parts = await split(hexToBytes(toHex32(secret)), shares, threshold);
  return parts.map(bytesToHex);
}

/** Recovers the secret from enough shares; too few give a wrong value or throw. */
export async function recoverSecret(shareHexes: readonly string[]): Promise<bigint> {
  return BigInt(bytesToHex(await combine(shareHexes.map(hexToBytes))));
}
