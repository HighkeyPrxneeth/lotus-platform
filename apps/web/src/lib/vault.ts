/**
 * The patient's encrypted browser vault and the proofs built from it.
 *
 * The vault holds one long-lived patient secret plus prescription permits, encrypted with a key
 * derived from the patient's passphrase (PBKDF2, 600k iterations) and stored in IndexedDB. Recall
 * matching and Groth16 proving both run here, in the page, so the secret never leaves the device.
 */
import {
  LotMerkleTree,
  commitmentAt,
  newPatientSecret,
  nullifierHash,
  recoverSecret,
  splitSecret,
} from "@lotus/zk";
import { canonical, signal, topic } from "@lotus/domain/crypto";
import { getSafetyKey, uploadAnonymousReport } from "./api/endpoints";
import type { AnonymousUpload, PublicFeed, PublicLeaf, SignedReceipt } from "./api/types";
import { base64ToBytes, bytesToBase64 } from "./encoding";
import type { Language } from "./i18n";

export interface VaultPermit {
  id: string;
  permitSecret: string;
  network: string;
  [field: string]: unknown;
}

export interface Wallet {
  version: 2;
  /** Decimal string of the patient secret field element. */
  secret: string;
  nextIndex: number;
  issuedIndices: number[];
  permits: VaultPermit[];
  guardianShares: string[];
  guardianNames: string[];
  language: Language;
  createdAt: number;
  acknowledged?: string[];
  [field: string]: unknown;
}

interface StoredVault {
  salt: string;
  iv?: string;
  data?: string;
}

export interface EncryptedBackup {
  version: 2;
  iv: string;
  data: string;
  at: number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
let sessionKey: CryptoKey | null = null;
let queue: Promise<unknown> = Promise.resolve();

let database: Promise<IDBDatabase> | null = null;
function openDatabase() {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("lotus-private-vault", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("values");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return database;
}

async function read<T>(key: string): Promise<T | undefined> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction("values").objectStore("values").get(key);
    request.onsuccess = () => resolve(request.result as T | undefined);
    request.onerror = () => reject(request.error);
  });
}

async function write(key: string, value: unknown): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("values", "readwrite");
    tx.objectStore("values").put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function derive(passphrase: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey(
    "raw",
    encoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600_000 },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export const hasVault = async () => Boolean(await read<StoredVault>("vault"));

export const lockVault = () => {
  sessionKey = null;
};

export const vaultUnlocked = () => Boolean(sessionKey);

/** Encrypts and stores the wallet. Writes are serialized so concurrent saves cannot interleave. */
export function saveVault(wallet: Wallet): Promise<Wallet> {
  const key = sessionKey;
  if (!key) return Promise.reject(new Error("Vault is locked."));
  const task = queue.then(async () => {
    const current = await read<StoredVault>("vault");
    if (!current) throw new Error("Vault is unavailable.");
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      encoder.encode(JSON.stringify(wallet)),
    );
    await write("vault", {
      salt: current.salt,
      iv: bytesToBase64(iv),
      data: bytesToBase64(new Uint8Array(data)),
    });
    return wallet;
  });
  queue = task.catch(() => undefined);
  return task;
}

export async function createVault(passphrase: string, wallet?: Wallet): Promise<Wallet> {
  if (typeof passphrase !== "string" || passphrase.length < 12)
    throw new Error("Use a vault passphrase with at least 12 characters.");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  sessionKey = await derive(passphrase, salt);
  await write("vault", { salt: bytesToBase64(salt) });
  return saveVault(
    wallet ?? {
      version: 2,
      secret: newPatientSecret().toString(),
      nextIndex: 0,
      issuedIndices: [],
      permits: [],
      guardianShares: [],
      guardianNames: ["Personal guardian", "Pharmacy guardian", "Recovery guardian"],
      language: "en",
      createdAt: Date.now(),
    },
  );
}

export async function unlockVault(passphrase: string): Promise<Wallet> {
  const raw = await read<StoredVault>("vault");
  if (!raw?.iv || !raw.data) throw new Error("No private vault on this browser.");
  const key = await derive(passphrase, base64ToBytes(raw.salt));
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToBytes(raw.iv) },
      key,
      base64ToBytes(raw.data),
    );
    const wallet = JSON.parse(decoder.decode(plain)) as Wallet;
    sessionKey = key;
    return wallet;
  } catch {
    throw new Error("Passphrase could not unlock this vault.");
  }
}

/** Splits the secret 2-of-3 for the patient's guardians. */
export async function withGuardianShares(wallet: Wallet): Promise<Wallet> {
  return { ...wallet, guardianShares: await splitSecret(wallet.secret) };
}

async function backupKey(secret: string, usage: KeyUsage) {
  return crypto.subtle.importKey(
    "raw",
    await crypto.subtle.digest("SHA-256", encoder.encode(`LOTUS_BACKUP:${secret}`)),
    { name: "AES-GCM" },
    false,
    [usage],
  );
}

/** A backup that only the guardian-recovered secret can open. Shares themselves are excluded. */
export async function exportBackup(wallet: Wallet): Promise<EncryptedBackup> {
  const key = await backupKey(wallet.secret, "encrypt");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const safe = { ...wallet, guardianShares: [] };
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(JSON.stringify(safe)),
  );
  return {
    version: 2,
    iv: bytesToBase64(iv),
    data: bytesToBase64(new Uint8Array(data)),
    at: Date.now(),
  };
}

export async function restoreBackup(
  shares: string[],
  backup: EncryptedBackup,
  passphrase: string,
): Promise<Wallet> {
  const secret = (await recoverSecret(shares)).toString();
  const key = await backupKey(secret, "decrypt");
  let wallet: Wallet;
  try {
    wallet = JSON.parse(
      decoder.decode(
        await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: base64ToBytes(backup.iv) },
          key,
          base64ToBytes(backup.data),
        ),
      ),
    ) as Wallet;
  } catch {
    throw new Error("These shares do not match the encrypted backup.");
  }
  if (wallet.secret !== secret) throw new Error("Recovery package mismatch.");
  return createVault(passphrase, { ...wallet, guardianShares: [] });
}

export interface CounterCode {
  v: 2;
  permitId: string;
  permitSecret: string;
  commitment: string;
  index: number;
  network: string;
}

/** Reserves the next commitment index and returns the one-time code shown at the counter. */
export async function reserveCode(
  wallet: Wallet,
  permit: VaultPermit,
): Promise<{ wallet: Wallet; code: CounterCode }> {
  const index = wallet.nextIndex;
  const next = { ...wallet, nextIndex: index + 1, issuedIndices: [...wallet.issuedIndices, index] };
  await saveVault(next);
  return {
    wallet: next,
    code: {
      v: 2,
      permitId: permit.id,
      permitSecret: permit.permitSecret,
      commitment: commitmentAt(wallet.secret, index).toString(),
      index,
      network: permit.network,
    },
  };
}

export interface MatchedLeaf extends PublicLeaf {
  index: number;
}

/** Finds this patient's dispense records in the public feed, entirely on-device. */
export function matching(wallet: Wallet, feed: Pick<PublicFeed, "leaves">): MatchedLeaf[] {
  const commitments = new Map<string, number>();
  for (const index of wallet.issuedIndices)
    commitments.set(commitmentAt(wallet.secret, index).toString(), index);
  return feed.leaves
    .filter((leaf) => commitments.has(leaf.commitment))
    .map((leaf) => ({ ...leaf, index: commitments.get(leaf.commitment)! }));
}

export type ProofKind = "ack" | "report";

/**
 * Builds an anonymous Groth16 membership proof for a recall acknowledgement (`value` = action)
 * or a side-effect report (`value` = severity, `digest` = encrypted report digest).
 */
export async function membership(
  wallet: Wallet,
  receipt: MatchedLeaf,
  feed: PublicFeed,
  kind: ProofKind,
  value: number,
  digest = "",
): Promise<Record<string, unknown>> {
  const leaves = feed.leaves
    .filter((leaf) => leaf.lotId === receipt.lotId && leaf.segment === receipt.segment)
    .sort((a, b) => a.leafIndex - b.leafIndex)
    .map((leaf) => leaf.commitment);
  const tree = new LotMerkleTree(leaves);
  const path = tree.path(receipt.leafIndex);
  const scope =
    kind === "ack" ? feed.recalls.find((r) => r.lotId === receipt.lotId)?.id : receipt.lotId;
  if (!scope) throw new Error("Recall unavailable.");
  const external = topic(feed.network, kind, scope);
  const nullifier = nullifierHash(wallet.secret, external).toString();
  const snarkjs = await import("snarkjs");
  const { proof } = await snarkjs.groth16.fullProve(
    {
      root: path.root.toString(),
      nullifierHash: nullifier,
      externalNullifier: external,
      signalHash: signal(kind, value, digest),
      secret: wallet.secret,
      index: String(receipt.index),
      depth: String(path.depth),
      pathElements: path.pathElements.map(String),
      pathIndices: path.pathIndices.map(String),
    },
    "/zk/lotus_membership.wasm",
    "/zk/lotus_final.zkey",
  );
  return {
    proof,
    root: path.root.toString(),
    nullifierHash: nullifier,
    segment: receipt.segment,
    lotId: receipt.lotId,
    ...(kind === "ack"
      ? { recallId: scope, action: value }
      : { severity: value, reportDigest: digest }),
    requestId: crypto.randomUUID(),
  };
}

/** Encrypts a side-effect report to the safety authority's key and uploads it anonymously. */
export async function encryptedReport(text: string): Promise<AnonymousUpload> {
  const { jwk } = await getSafetyKey();
  const recipient = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["encrypt"],
  );
  const aes = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, encoder.encode(text));
  const raw = await crypto.subtle.exportKey("raw", aes);
  const key = await crypto.subtle.encrypt("RSA-OAEP", recipient, raw);
  return uploadAnonymousReport({
    v: 1,
    key: bytesToBase64(new Uint8Array(key)),
    iv: bytesToBase64(iv),
    data: bytesToBase64(new Uint8Array(data)),
  });
}

export const cacheFeed = (feed: PublicFeed) => write("feed", feed);
export const cachedFeed = () => read<PublicFeed>("feed");

/** Checks a pharmacy receipt's ECDSA signature against the network's published receipt key. */
export async function verifyReceipt(record: SignedReceipt, feed: PublicFeed): Promise<void> {
  if (!record.signature || record.network !== feed.network || !feed.receiptKey)
    throw new Error("This receipt is unsigned or belongs to another network.");
  const { signature, ...content } = record;
  const key = await crypto.subtle.importKey(
    "jwk",
    feed.receiptKey,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
  const valid = await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    base64ToBytes(signature),
    encoder.encode(canonical(content)),
  );
  if (!valid)
    throw new Error("Receipt signature is invalid. Ask the pharmacy for its committed receipt.");
}
