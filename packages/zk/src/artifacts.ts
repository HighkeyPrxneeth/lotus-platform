/** Where the compiled circuit and its keys live on disk (Node only; browsers fetch them by URL). */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const artifact = (name: string): string =>
  fileURLToPath(new URL(`../artifacts/${name}`, import.meta.url));

/** Absolute paths of the shipped Groth16 artifacts for circuits/lotus_membership.circom. */
export const artifacts = Object.freeze({
  /** Witness generator, input to `groth16.fullProve`. */
  wasm: artifact("lotus_membership.wasm"),
  /** Proving key, input to `groth16.fullProve`. */
  zkey: artifact("lotus_final.zkey"),
  /** Verification key, input to `groth16.verify` (the chaincode and the local ledger). */
  verificationKey: artifact("verification_key.json"),
});

/** The parsed verification key, as `groth16.verify` takes it. */
export function loadVerificationKey(): unknown {
  return JSON.parse(readFileSync(artifacts.verificationKey, "utf8"));
}
