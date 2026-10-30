import { hexlify, keccak256, randomBytes } from "ethers";
import { poseidon2 } from "poseidon-lite";
import { randomFieldElement, type FieldInput } from "./field.ts";

/**
 * Patient-side cryptography.
 *
 * One long-lived `patientSecret` (a field element) never leaves the patient's device except as
 * guardian shares. Every dispense i uses a deterministic nonce:
 *
 *     nonce_i      = Poseidon(secret, i)
 *     commitment_i = Poseidon(secret, nonce_i)
 *
 * Deriving nonces from the secret means recovering the secret recovers the whole dispense
 * history; random nonces would be lost with the phone.
 */
export function newPatientSecret(): bigint {
  return randomFieldElement();
}

export function nonceAt(secret: FieldInput, index: FieldInput): bigint {
  return poseidon2([BigInt(secret), BigInt(index)]);
}

export function commitmentAt(secret: FieldInput, index: FieldInput): bigint {
  return poseidon2([BigInt(secret), nonceAt(secret, index)]);
}

/**
 * Nullifiers bind the secret to a topic (one recall, or one lot's reports), not to a dispense, so
 * each patient can send exactly one signal per topic however many times they were dispensed to.
 */
export function nullifierHash(secret: FieldInput, externalNullifier: FieldInput): bigint {
  return poseidon2([BigInt(secret), BigInt(externalNullifier)]);
}

export interface PermitCredential {
  /** Single-use secret the patient keeps and shows at the counter. */
  permitSecret: string;
  /** keccak256(permitSecret): the only thing the prescriber records on the ledger. */
  holderCommit: string;
}

/** Fresh, single-use permit secret so prescriptions are unlinkable to each other. */
export function newPermit(): PermitCredential {
  const permitSecret = hexlify(randomBytes(32));
  return { permitSecret, holderCommit: keccak256(permitSecret) };
}

export interface CounterQrInput {
  secret: FieldInput;
  index: FieldInput;
  permitId: string | number;
  permitSecret: string;
}

/** Payload the patient shows as a QR code at the pharmacy counter. No patient secret is included. */
export function counterQrPayload({
  secret,
  index,
  permitId,
  permitSecret,
}: CounterQrInput): string {
  return JSON.stringify({
    v: 1,
    permitId: String(permitId),
    permitSecret,
    commitment: commitmentAt(secret, index).toString(),
  });
}

export interface DispenseRecord {
  commitment: FieldInput;
  lotKey?: string;
}

export interface RecallMatch<T extends DispenseRecord> {
  myDispenses: (T & { index: number })[];
  affected: (T & { index: number })[];
  nextIndex: number;
}

/**
 * Local recall matching. Scans commitment indices 0.. until `gapLimit` consecutive indices have no
 * recorded dispense (the same idea as HD-wallet address discovery). Runs entirely on the device:
 * the ledger never learns which commitments belong to whom.
 *
 * @param dispensed       public leaves, e.g. `{ commitment, lotKey }`
 * @param recalledLotKeys lot keys under recall
 */
export function matchRecalls<T extends DispenseRecord>(
  secret: FieldInput,
  dispensed: readonly T[],
  recalledLotKeys: ReadonlySet<string | undefined>,
  gapLimit = 20,
): RecallMatch<T> {
  const byCommitment = new Map(dispensed.map((d) => [BigInt(d.commitment).toString(), d]));
  const mine: (T & { index: number })[] = [];
  let misses = 0;
  for (let i = 0; misses < gapLimit; i++) {
    const hit = byCommitment.get(commitmentAt(secret, i).toString());
    if (hit) {
      mine.push({ ...hit, index: i });
      misses = 0;
    } else misses++;
  }
  return {
    myDispenses: mine,
    affected: mine.filter((d) => recalledLotKeys.has(d.lotKey)),
    nextIndex: mine.length ? Math.max(...mine.map((d) => d.index)) + 1 : 0,
  };
}
