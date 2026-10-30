import { id, AbiCoder } from "ethers";

/** BN254 scalar field order: every public signal of the membership circuit lives below it. */
export const FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;

const coder = AbiCoder.defaultAbiCoder();

/**
 * External nullifier for one anonymous signal kind in one scope (a recall id or a lot id).
 * The network name is part of the preimage so a proof accepted on one network can't be replayed
 * on another.
 */
export const topic = (network: string, kind: string, scope: string): string =>
  (BigInt(id(`LOTUS:v2:${network}:${kind}:${scope}`)) % FIELD).toString();

/** Signal hash that binds a proof to the action or severity (and report digest) it carries. */
export const signal = (kind: string, value: number, digest = ""): string =>
  (
    BigInt(id(coder.encode(["string", "uint8", "string"], [kind, value, digest]))) % FIELD
  ).toString();

/** Deterministic JSON with sorted object keys, so equal content always hashes and signs equally. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}
