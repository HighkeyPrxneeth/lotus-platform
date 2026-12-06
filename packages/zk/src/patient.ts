// Patient-side cryptography: the patient secret, the one-time codes shown at the counter, permit
// credentials and finding the patient's own dispenses in public data.
//
// One long-lived `patientSecret` (a field element, see field.ts) never leaves the patient's device
// except as guardian shares. Every dispense i uses a nonce (a number used once) derived from it,
// with Poseidon, a hash function that is cheap to compute inside the proof circuit:
//
//     nonce_i      = Poseidon(secret, i)
//     commitment_i = Poseidon(secret, nonce_i)
//
// Deriving nonces from the secret means recovering the secret recovers the whole dispense
// history; random nonces would be lost with the phone.
import { hexlify, keccak256, randomBytes } from "ethers";
import { poseidon2 } from "poseidon-lite";
import { randomFieldElement, type FieldInput } from "./field.ts";

/** A fresh patient secret. */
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
 * A nullifier is a one-time tag that stops the same patient signaling twice. It binds the secret
 * to a topic (one recall, or one lot's reports), not to a dispense, so each patient can send
 * exactly one signal per topic however many times they were dispensed to.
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
 * Local recall matching. Scans commitment indices 0, 1, 2, ... until `gapLimit` indices in a row
 * have no recorded dispense, the way a crypto wallet rediscovers its addresses from a seed: a long
 * enough run of unused indices is taken to mean no later ones were used. Runs entirely on the
 * device, so the ledger never learns which commitments belong to whom.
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
  const byCommitment = new Map(
    dispensed.map((record) => [BigInt(record.commitment).toString(), record]),
  );
  const mine: (T & { index: number })[] = [];
  let missesInARow = 0;
  for (let i = 0; missesInARow < gapLimit; i++) {
    const hit = byCommitment.get(commitmentAt(secret, i).toString());
    if (hit) {
      mine.push({ ...hit, index: i });
      missesInARow = 0;
    } else missesInARow++;
  }
  return {
    myDispenses: mine,
    affected: mine.filter((record) => recalledLotKeys.has(record.lotKey)),
    // The index after the highest one used, so the next code is never a repeat.
    nextIndex: mine.length ? Math.max(...mine.map((record) => record.index)) + 1 : 0,
  };
}
