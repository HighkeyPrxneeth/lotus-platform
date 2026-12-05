/**
 * The patient's encrypted browser vault.
 *
 * The vault holds one long-lived patient secret plus prescription permits and receipts, encrypted
 * with a key derived from the patient's passphrase and stored in IndexedDB. Recall matching and
 * Groth16 proving (see recalls.ts, proofs.ts) both run in the page, so the secret never leaves the
 * device except as guardian shares and inside the encrypted backup.
 */
import { commitmentAt, newPatientSecret, recoverSecret, splitSecret } from "@lotus/zk";
import type { PublicFeed } from "@/lib/api/types";
import { base64ToBytes, bytesToBase64 } from "@/lib/encoding";
import type { Language } from "@/lib/i18n";
import { keyValueStore } from "./idb";
import { MIN_PASSPHRASE_LENGTH, deriveKey, newSalt, seal, unseal, type Sealed } from "./sealed";
import { TextError } from "@/lib/i18n";

/**
 * Indices skipped after a restore, because codes shown after the backup left no local trace. A
 * commitment index must never be used twice, so the restored vault starts safely past them.
 */
export const RESTORE_INDEX_SKIP = 20;

/** A prescription the patient has added, with the secret that proves it is theirs. */
export interface VaultPermit {
  id: string;
  code: string;
  namespace: string;
  quantity: string;
  expiry: number;
  permitSecret: string;
  holderCommit: string;
  network: string;
}

/** A verified dispense receipt. The pharmacy's identity is deliberately not kept on the device. */
export interface VaultReceipt {
  id: string;
  lotId: string;
  quantity: string;
  commitment: string;
  at: number;
}

/** A person holding one share of the patient's secret, for recovery. */
export interface Guardian {
  name: string;
  /** Null once restored from a backup, which never carries shares. */
  share: string | null;
  handedOver: boolean;
}

export interface GuardianArrangement {
  /** Travels with each share, so recovery can tell shares of different arrangements apart. */
  id: string;
  createdAt: number;
  guardians: Guardian[];
}

/** What the patient sent about a recall, so the app shows it as done. */
interface SentAcknowledgement {
  /** Null when the ledger reported an earlier acknowledgement from this secret. */
  action: 1 | 2 | 3 | null;
  at: number;
}

/** A side-effect report the patient sent about a lot. */
interface SentReport {
  id: string | null;
  severity: number | null;
  at: number;
}

/** When the last backup was made and how many items it held, to tell whether it is out of date. */
interface BackupMark {
  at: number;
  permits: number;
  receipts: number;
  codes: number;
}

/** Everything the vault holds, encrypted as one value. */
export interface Wallet {
  version: 2;
  /**
   * Decimal string of the patient secret field element (a number below the size limit the proof
   * system works with). Every commitment and nullifier is computed from it.
   */
  secret: string;
  /** The next unused commitment index. */
  nextIndex: number;
  /** Every index already handed out in a counter code. */
  issuedIndices: number[];
  permits: VaultPermit[];
  receipts: VaultReceipt[];
  guardians: GuardianArrangement | null;
  acknowledged: Record<string, SentAcknowledgement>;
  reported: Record<string, SentReport>;
  notifications: boolean;
  /** Recall ids already announced, so a notification fires once per recall. */
  notified: string[];
  backup: BackupMark | null;
  language: Language;
  createdAt: number;
}

/** What is saved in IndexedDB: the sealed wallet and the salt its key was made with. */
interface StoredVault extends Sealed {
  salt: string;
}

/** A backup file: the wallet sealed with a key made from the patient secret (not the passphrase). */
export interface EncryptedBackup extends Sealed {
  version: 2;
  at: number;
}

const store = keyValueStore("lotus-private-vault");
const encoder = new TextEncoder();
const decoder = new TextDecoder();
/** The unlocked vault's key, held in memory only until the vault locks or the page closes. */
let sessionKey: CryptoKey | null = null;
/** The chain of pending saves: each save starts only after the one before it has finished. */
let queue: Promise<unknown> = Promise.resolve();

/** Whether this browser has a vault, without needing the passphrase. */
export const hasVault = async () => Boolean(await store.read<StoredVault>("vault"));

/** Forgets the key, so the vault must be unlocked with the passphrase again. */
export const lockVault = () => {
  sessionKey = null;
};

/** Encrypts and stores the wallet. Writes are serialized so concurrent saves cannot interleave. */
export function saveVault(wallet: Wallet): Promise<Wallet> {
  const key = sessionKey;
  if (!key) return Promise.reject(new TextError("errLocked"));
  const task = queue.then(async () => {
    const current = await store.read<StoredVault>("vault");
    if (!current) throw new TextError("errUnavailable");
    const sealed = await seal(key, wallet);
    await store.write("vault", { salt: current.salt, ...sealed });
    return wallet;
  });
  // A failed save must not block the saves queued after it.
  queue = task.catch(() => undefined);
  return task;
}

/** A fresh wallet with a new random patient secret. */
export const newWallet = (language: Language = "en"): Wallet => ({
  version: 2,
  secret: newPatientSecret().toString(),
  nextIndex: 0,
  issuedIndices: [],
  permits: [],
  receipts: [],
  guardians: null,
  acknowledged: {},
  reported: {},
  notifications: false,
  notified: [],
  backup: null,
  language,
  createdAt: Date.now(),
});

/** Salt and ciphertext land in one write, so a failure can never leave a half-made vault. */
export async function createVault(passphrase: string, wallet = newWallet()): Promise<Wallet> {
  if (typeof passphrase !== "string" || passphrase.length < MIN_PASSPHRASE_LENGTH)
    throw new TextError("passphraseShort");
  const salt = newSalt();
  const key = await deriveKey(passphrase, salt);
  const sealed = await seal(key, wallet);
  await store.write("vault", { salt, ...sealed });
  sessionKey = key;
  return wallet;
}

/** Opens the vault with the passphrase and keeps its key for later saves. */
export async function unlockVault(passphrase: string): Promise<Wallet> {
  const raw = await store.read<StoredVault>("vault");
  if (!raw) throw new TextError("errNoVault");
  const key = await deriveKey(passphrase, raw.salt);
  try {
    const wallet = await unseal<Wallet>(key, raw);
    sessionKey = key;
    return wallet;
  } catch {
    throw new TextError("errWrongPassphrase");
  }
}

/** Reserves the next commitment index. It is on disk before this resolves, or it throws. */
export async function allocateIndex(wallet: Wallet): Promise<{ wallet: Wallet; index: number }> {
  const index = wallet.nextIndex;
  const next = { ...wallet, nextIndex: index + 1, issuedIndices: [...wallet.issuedIndices, index] };
  await saveVault(next);
  return { wallet: next, index };
}

/** The code shown at the pharmacy counter (read by parsePatientCode in the console). */
export interface CounterCode {
  v: 2;
  permitId: string;
  permitSecret: string;
  commitment: string;
  network: string;
}

/**
 * Allocates a one-time index and builds the code shown at the counter. The index itself stays out
 * of the code: it would tell the pharmacy how many codes this patient has used before.
 */
export async function reserveCode(
  wallet: Wallet,
  permit: VaultPermit,
): Promise<{ wallet: Wallet; code: CounterCode }> {
  const { wallet: next, index } = await allocateIndex(wallet);
  return {
    wallet: next,
    code: {
      v: 2,
      permitId: permit.id,
      permitSecret: permit.permitSecret,
      commitment: commitmentAt(wallet.secret, index).toString(),
      network: permit.network,
    },
  };
}

/** Splits the secret 2-of-3. A replacement keeps guardian names but issues unrelated shares. */
export async function withGuardians(wallet: Wallet, names?: string[]): Promise<Wallet> {
  const shares = await splitSecret(wallet.secret);
  const current = wallet.guardians?.guardians;
  return {
    ...wallet,
    guardians: {
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      guardians: shares.map((share, index) => ({
        name: names?.[index] ?? current?.[index]?.name ?? `Guardian ${index + 1}`,
        share,
        handedOver: false,
      })),
    },
  };
}

/**
 * The backup's AES key: the SHA-256 of the labeled patient secret. Anyone with the secret (or two
 * guardian shares, which recover it) can make the key again; no one else can.
 */
async function backupKey(secret: string, usage: KeyUsage) {
  return crypto.subtle.importKey(
    "raw",
    await crypto.subtle.digest("SHA-256", encoder.encode(`LOTUS_BACKUP:${secret}`)),
    { name: "AES-GCM" },
    false,
    [usage],
  );
}

/** A copy of the wallet with every guardian share blanked out (the names stay). */
const withoutShares = (wallet: Wallet): Wallet => {
  if (!wallet.guardians) return wallet;
  return {
    ...wallet,
    guardians: {
      ...wallet.guardians,
      guardians: wallet.guardians.guardians.map((guardian) => ({ ...guardian, share: null })),
    },
  };
};

/** A backup that only the guardian-recovered secret can open. Shares themselves are excluded. */
export async function exportBackup(wallet: Wallet): Promise<EncryptedBackup> {
  const key = await backupKey(wallet.secret, "encrypt");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(JSON.stringify(withoutShares(wallet))),
  );
  return {
    version: 2,
    iv: bytesToBase64(iv),
    data: bytesToBase64(new Uint8Array(data)),
    at: Date.now(),
  };
}

/** Records that a backup was just made, with how many items it held. */
export const markBackedUp = (wallet: Wallet, at: number): Wallet => ({
  ...wallet,
  backup: {
    at,
    permits: wallet.permits.length,
    receipts: wallet.receipts.length,
    codes: wallet.issuedIndices.length,
  },
});

export interface BackupStatus {
  state: "none" | "current" | "behind";
  /** What the latest backup does not contain yet. */
  missing: { permits: number; receipts: number; codes: number };
}

/** Whether a backup exists and, if so, what has been added since. */
export function backupStatus(wallet: Wallet): BackupStatus {
  const { backup } = wallet;
  const missing = {
    permits: Math.max(wallet.permits.length - (backup?.permits ?? 0), 0),
    receipts: Math.max(wallet.receipts.length - (backup?.receipts ?? 0), 0),
    codes: Math.max(wallet.issuedIndices.length - (backup?.codes ?? 0), 0),
  };
  if (!backup) return { state: "none", missing };
  const behind = missing.permits > 0 || missing.receipts > 0 || missing.codes > 0;
  return { state: behind ? "behind" : "current", missing };
}

/** Reads a backup file's text. Throws a plain-language error for anything else. */
export function parseBackup(text: string): EncryptedBackup {
  try {
    const backup = JSON.parse(text) as EncryptedBackup;
    if (backup.version === 2 && backup.iv && backup.data && backup.at) return backup;
  } catch {
    // Falls through to the plain-language message.
  }
  throw new TextError("errNotBackup");
}

/** The wallet in a backup, or null if this secret cannot open it or it belongs to another vault. */
async function openBackup(secret: string, backup: EncryptedBackup): Promise<Wallet | null> {
  const key = await backupKey(secret, "decrypt");
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToBytes(backup.iv) },
      key,
      base64ToBytes(backup.data),
    );
    const wallet = JSON.parse(decoder.decode(plain)) as Wallet;
    return wallet.secret === secret ? wallet : null;
  } catch {
    return null;
  }
}

/** Recovers the patient secret from two different guardian shares. */
async function combineShares(shares: string[]): Promise<string> {
  if (new Set(shares).size < 2) throw new TextError("errTwoShares");
  try {
    return (await recoverSecret(shares)).toString();
  } catch {
    throw new TextError("errCombine");
  }
}

/** Opens a backup with two guardian shares and installs it as this browser's vault. */
export async function restoreBackup(
  shares: string[],
  backup: EncryptedBackup,
  passphrase: string,
): Promise<Wallet> {
  const wallet = await openBackup(await combineShares(shares), backup);
  if (!wallet) throw new TextError("errShareMismatch");
  return createVault(passphrase, {
    ...wallet,
    nextIndex: wallet.nextIndex + RESTORE_INDEX_SKIP,
    backup: null,
  });
}

/** Brings records from an older backup of the same vault back into the open wallet. */
export async function importBackup(wallet: Wallet, backup: EncryptedBackup): Promise<Wallet> {
  const restored = await openBackup(wallet.secret, backup);
  if (!restored) throw new TextError("errOtherVault");
  // One item per id. The open wallet's items come last in each list, so its copy wins.
  const unique = <T extends { id: string }>(items: T[]) => [
    ...new Map(items.map((item) => [item.id, item])).values(),
  ];
  return {
    ...wallet,
    nextIndex: Math.max(wallet.nextIndex, restored.nextIndex),
    issuedIndices: [...new Set([...wallet.issuedIndices, ...restored.issuedIndices])].sort(
      (a, b) => a - b,
    ),
    permits: unique([...restored.permits, ...wallet.permits]),
    receipts: unique([...restored.receipts, ...wallet.receipts]),
    acknowledged: { ...restored.acknowledged, ...wallet.acknowledged },
    reported: { ...restored.reported, ...wallet.reported },
  };
}

/** Saves the public feed on the device, so recalls can still be checked offline. */
export const cacheFeed = (feed: PublicFeed) => store.write("feed", feed);
/** The feed saved by cacheFeed, if any. */
export const cachedFeed = () => store.read<PublicFeed>("feed");
