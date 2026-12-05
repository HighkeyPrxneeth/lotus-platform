// Hashing helpers that the ledger and the patient's browser must compute identically. This file
// has no Node-only imports, so the web app can use it as `@lotus/domain/crypto`.
import { id as keccak256OfText, AbiCoder } from "ethers";

/**
 * BN254 scalar field order. BN254 is the elliptic curve the Groth16 proofs are built on, and its
 * scalar field is the range of numbers (0 up to one less than this prime) the membership circuit
 * computes with, so every public signal of a proof must be below it.
 */
export const FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;

const coder = AbiCoder.defaultAbiCoder();

/**
 * The topic of an anonymous signal kind in one scope (a recall id or a lot id). The circuit and
 * the proof code call the same value the "external nullifier": the patient's nullifier is
 * Poseidon(secret, topic), so one secret yields one nullifier per topic and can be counted once.
 *
 * It is keccak256 (the Ethereum hash) of a tagged string, reduced modulo FIELD because a
 * 256-bit hash can be larger than the circuit's numbers. The network name is part of the string
 * so a proof accepted on one network can't be replayed on another.
 */
export const topic = (network: string, kind: string, scope: string): string =>
  (BigInt(keccak256OfText(`LOTUS:v2:${network}:${kind}:${scope}`)) % FIELD).toString();

/**
 * Signal hash that binds a proof to the action or severity (and report digest) it carries, so a
 * relay can't change them without breaking the proof. The three values are ABI-encoded (the
 * standard Ethereum encoding, not the packed one), and the resulting "0x…" hex text is hashed
 * with keccak256, then reduced modulo FIELD.
 */
export const signal = (kind: string, value: number, digest = ""): string => {
  const encoded = coder.encode(["string", "uint8", "string"], [kind, value, digest]);
  return (BigInt(keccak256OfText(encoded)) % FIELD).toString();
};

/** Deterministic JSON with sorted object keys, so equal content always hashes and signs equally. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const members = Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`);
    return `{${members.join(",")}}`;
  }
  return JSON.stringify(value);
}
