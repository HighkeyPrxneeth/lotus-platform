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

/** What is saved on the device: the sealed share and the salt its key was made with. */
interface StoredShare extends Sealed {
  salt: string;
}

const store = keyValueStore("lotus-guardian-vault");

/** Whether this browser holds a share, without needing the passphrase. */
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
  const key = await deriveKey(passphrase, salt);
  const sealed = await seal(key, held);
  await store.write("share", { salt, ...sealed });
  return held;
}

/** Decrypts the held share. A wrong passphrase gives one plain error message. */
export async function openHeldShare(passphrase: string): Promise<HeldShare> {
  const raw = await store.read<StoredShare>("share");
  if (!raw) throw new Error("There is no share on this browser.");
  try {
    return await unseal<HeldShare>(await deriveKey(passphrase, raw.salt), raw);
  } catch {
    throw new Error("That passphrase doesn't open this share.");
  }
}

/** Deletes the held share from this browser. */
export const removeHeldShare = () => store.remove("share");
