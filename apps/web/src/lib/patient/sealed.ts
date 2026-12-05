/**
 * Passphrase sealing shared by the patient and guardian vaults: PBKDF2-SHA-256 (600k iterations)
 * into an AES-256-GCM key. The key stays non-extractable and only ever lives in memory.
 *
 * PBKDF2 turns a passphrase into a key by hashing it many times, which makes each guess slow for
 * an attacker. AES-GCM encrypts the data and also detects any change to it.
 */
import { base64ToBytes, bytesToBase64 } from "@/lib/encoding";

/** Encrypted data, stored as base64 text. */
export interface Sealed {
  /** The random starting value for this one encryption (a new one every time a value is sealed). */
  iv: string;
  /** The encrypted bytes, with AES-GCM's tamper check attached. */
  data: string;
}

/** The shortest passphrase the vaults accept. */
export const MIN_PASSPHRASE_LENGTH = 12;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * A random salt: stored next to the sealed data and mixed into the passphrase, so the same
 * passphrase gives a different key in every vault.
 */
export const newSalt = () => bytesToBase64(crypto.getRandomValues(new Uint8Array(16)));

/** The encryption key for a passphrase and salt. Deliberately slow, so it takes a noticeable moment. */
export async function deriveKey(passphrase: string, salt: string): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    "raw",
    encoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: base64ToBytes(salt), iterations: 600_000 },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Encrypts any JSON-serializable value. */
export async function seal(key: CryptoKey, value: unknown): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(JSON.stringify(value)),
  );
  return { iv: bytesToBase64(iv), data: bytesToBase64(new Uint8Array(data)) };
}

/** Throws when the key is wrong or the ciphertext was changed (AES-GCM authenticates both). */
export async function unseal<T>(key: CryptoKey, sealed: Sealed): Promise<T> {
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64ToBytes(sealed.iv) },
    key,
    base64ToBytes(sealed.data),
  );
  return JSON.parse(decoder.decode(plain)) as T;
}

export type PassphraseStrength = "short" | "fair" | "good" | "strong";

/**
 * A hint, not a gate beyond the minimum length. Length dominates: four or five ordinary words beat
 * a short string of symbols, and the hint should push people toward the memorable option.
 */
export function passphraseStrength(passphrase: string): PassphraseStrength {
  const trimmed = passphrase.trim();
  if (trimmed.length < MIN_PASSPHRASE_LENGTH) return "short";
  const distinct = new Set(trimmed.toLowerCase()).size;
  if (distinct < 6) return "fair";
  const words = trimmed.split(/\s+/).length;
  if (trimmed.length >= 20 || (trimmed.length >= 16 && words >= 3)) return "strong";
  return trimmed.length >= 15 || words >= 3 ? "good" : "fair";
}
