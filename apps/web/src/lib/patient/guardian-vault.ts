/**
 * The guardian's vault: one share, encrypted with the guardian's own passphrase in a store that is
 * separate from any patient vault on the same browser.
 */
import type { GuardianHandover } from "./credentials";
import { keyValueStore } from "./idb";
import { MIN_PASSPHRASE_LENGTH, deriveKey, newSalt, seal, unseal, type Sealed } from "./sealed";

export interface HeldShare {
  handover: GuardianHandover;
  acceptedAt: number;
}

interface StoredShare extends Sealed {
  salt: string;
}

const store = keyValueStore("lotus-guardian-vault");

export const hasHeldShare = async () => Boolean(await store.read<StoredShare>("share"));

/** Encrypts the handover. Replaces any share already held in one atomic write. */
export async function acceptShare(
  handover: GuardianHandover,
  passphrase: string,
): Promise<HeldShare> {
  if (passphrase.length < MIN_PASSPHRASE_LENGTH)
    throw new Error(`Use a passphrase with at least ${MIN_PASSPHRASE_LENGTH} characters.`);
  const held = { handover, acceptedAt: Date.now() };
  const salt = newSalt();
  await store.write("share", { salt, ...(await seal(await deriveKey(passphrase, salt), held)) });
  return held;
}

export async function openHeldShare(passphrase: string): Promise<HeldShare> {
  const raw = await store.read<StoredShare>("share");
  if (!raw) throw new Error("There is no share on this browser.");
  try {
    return await unseal<HeldShare>(await deriveKey(passphrase, raw.salt), raw);
  } catch {
    throw new Error("That passphrase doesn't open this share.");
  }
}

export const removeHeldShare = () => store.remove("share");
