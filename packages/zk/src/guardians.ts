import { combine, split } from "shamir-secret-sharing";
import { toHex32, type FieldInput } from "./field.ts";

/**
 * Guardian recovery: the patient secret is split 2-of-3.
 *
 * Default guardians are the patient's device, the pharmacy of record and the prescriber, but the
 * patient may swap either professional for a personal guardian (family member). That matters
 * because pharmacy + prescriber together already know who the patient is.
 */
const hexToBytes = (hex: string): Uint8Array =>
  Uint8Array.from((hex.replace(/^0x/, "").match(/.{2}/g) ?? []).map((b) => parseInt(b, 16)));
const bytesToHex = (bytes: Uint8Array): string =>
  "0x" + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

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

export async function recoverSecret(shareHexes: readonly string[]): Promise<bigint> {
  return BigInt(bytesToHex(await combine(shareHexes.map(hexToBytes))));
}
