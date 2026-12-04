/**
 * The API's secret keys, created on first start in the data directory and read back on later
 * starts: the storage key, the safety authority's report key and the receipt signing key.
 * Also pins a data directory to the one ledger it was created for.
 */
import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  sign,
  type JsonWebKey,
  type KeyObject,
} from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { canonical } from "@lotus/domain/crypto";
import { StartupError, type LedgerMode } from "../config.ts";
import type { DispenseReceipt } from "../types.ts";

export interface KeyMaterial {
  /** AES-256-GCM key for documents and drafts at rest. */
  storageKey: Buffer;
  /** RSA-OAEP key that decrypts anonymous side-effect reports (safety staff only). */
  safetyPrivate: KeyObject;
  safetyPublicJwk: JsonWebKey;
  /** P-256 key that signs dispense receipts so anyone can verify them offline. */
  receiptPrivate: KeyObject;
  receiptPublicJwk: JsonWebKey;
}

/** Reads a key file, first creating it, readable by the owner only (mode 0600), if missing. */
function readOrCreate(path: string, create: () => string | Buffer): Buffer {
  if (!existsSync(path)) writeFileSync(path, create(), { mode: 0o600 });
  return readFileSync(path);
}

/** Loads every key from the data directory, creating any that do not exist yet. */
export function loadKeyMaterial(dataDir: string): KeyMaterial {
  const storageKey = readOrCreate(resolve(dataDir, "storage.key"), () => randomBytes(32));
  const safetyPrivate = createPrivateKey(
    readOrCreate(
      resolve(dataDir, "safety-private.pem"),
      () =>
        generateKeyPairSync("rsa", {
          modulusLength: 3072,
          privateKeyEncoding: { type: "pkcs8", format: "pem" },
          publicKeyEncoding: { type: "spki", format: "pem" },
        }).privateKey,
    ),
  );
  const receiptPrivate = createPrivateKey(
    readOrCreate(
      resolve(dataDir, "receipt-private.pem"),
      () =>
        generateKeyPairSync("ec", {
          namedCurve: "prime256v1",
          privateKeyEncoding: { type: "pkcs8", format: "pem" },
          publicKeyEncoding: { type: "spki", format: "pem" },
        }).privateKey,
    ),
  );
  return {
    storageKey,
    safetyPrivate,
    safetyPublicJwk: createPublicKey(safetyPrivate).export({ format: "jwk" }),
    receiptPrivate,
    receiptPublicJwk: createPublicKey(receiptPrivate).export({ format: "jwk" }),
  };
}

export type SignedReceipt = DispenseReceipt & {
  v: number;
  type: "receipt";
  network: string;
  signature: string;
};
export type ReceiptSigner = (receipt: DispenseReceipt) => SignedReceipt;

/**
 * Returns a function that signs dispense receipts for this network. The signature covers the
 * canonical JSON of the record (keys sorted, so it is byte-for-byte reproducible) and uses the
 * plain r|s format ("ieee-p1363") that browsers' Web Crypto verifies.
 */
export function receiptSigner(key: KeyObject, network: string): ReceiptSigner {
  return (receipt) => {
    const record = { v: 2, type: "receipt" as const, network, ...receipt };
    const signature = sign("sha256", Buffer.from(canonical(record)), {
      key,
      dsaEncoding: "ieee-p1363",
    }).toString("base64");
    return { ...record, signature };
  };
}

/**
 * Pins a data directory to one ledger profile. Staff accounts and encrypted documents
 * belong to a specific ledger, so reusing the directory with another one is refused.
 */
export function claimLedgerProfile(
  dataDir: string,
  profile: { mode: LedgerMode; network: string },
) {
  const path = resolve(dataDir, "ledger-profile.json");
  if (!existsSync(path)) {
    writeFileSync(path, JSON.stringify(profile, null, 2), { mode: 0o600 });
    return;
  }
  const recorded = JSON.parse(readFileSync(path, "utf8"));
  if (recorded.mode !== profile.mode || recorded.network !== profile.network)
    throw new StartupError(
      `Data directory ${dataDir} belongs to a different ledger profile (${recorded.mode}, ${recorded.network}). Use a separate data directory (LOTUS_DATA_DIR) for each ledger.`,
    );
}
