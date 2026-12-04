/**
 * Makes the patient's anonymous membership proof: a Groth16 proof (a short zero-knowledge proof
 * checked without seeing its private inputs) that the patient's commitment is in the lot's tree.
 */
import type { Groth16Proof, groth16 } from "snarkjs";
import type { FieldInput } from "./field.ts";
import { nullifierHash } from "./patient.ts";
import { LotMerkleTree } from "./tree.ts";

export interface MembershipProofRequest {
  /** The snarkjs module, passed in so Node and the browser can each load it their own way. */
  snarkjs: { groth16: Pick<typeof groth16, "fullProve"> };
  /** Path, URL or bytes of lotus_membership.wasm. */
  wasm: string | Uint8Array;
  /** Path, URL or bytes of lotus_final.zkey. */
  zkey: string | Uint8Array;
  secret: FieldInput;
  /** The patient's dispense index i behind commitment_i. */
  index: FieldInput;
  /** Every commitment of the lot segment, ordered by leafIndex (the public `leaves`). */
  leaves: readonly FieldInput[];
  leafIndex: number;
  /** `topic(network, kind, scope)` from @lotus/domain/crypto. */
  externalNullifier: FieldInput;
  /** `signal(kind, value, digest)` from @lotus/domain/crypto. */
  signalHash: FieldInput;
}

export interface MembershipProof {
  root: bigint;
  nullifierHash: bigint;
  /** snarkjs Groth16 proof, verified as-is by the chaincode. */
  proof: Groth16Proof;
  /** [root, nullifierHash, externalNullifier, signalHash] as decimal strings. */
  publicSignals: string[];
}

/** Builds the circuit input for circuits/lotus_membership.circom and proves it with Groth16. */
export async function proveMembership({
  snarkjs,
  wasm,
  zkey,
  secret,
  index,
  leaves,
  leafIndex,
  externalNullifier,
  signalHash,
}: MembershipProofRequest): Promise<MembershipProof> {
  const tree = new LotMerkleTree(leaves);
  const { pathElements, pathIndices, depth, root } = tree.path(leafIndex);
  const nullifier = nullifierHash(secret, externalNullifier);
  const input = {
    root: root.toString(),
    nullifierHash: nullifier.toString(),
    externalNullifier: BigInt(externalNullifier).toString(),
    signalHash: BigInt(signalHash).toString(),
    secret: BigInt(secret).toString(),
    index: BigInt(index).toString(),
    depth: String(depth),
    pathElements: pathElements.map(String),
    pathIndices: pathIndices.map(String),
  };
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(input, wasm, zkey);
  return { root, nullifierHash: nullifier, proof, publicSignals };
}
