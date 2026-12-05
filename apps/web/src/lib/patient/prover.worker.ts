/**
 * Builds one zero-knowledge proof in a Web Worker (a background thread), so the page stays
 * responsive during the seconds proving takes. proofs.ts starts a fresh worker per proof and
 * closes it afterwards, which frees the large amount of memory proving uses.
 */
import { groth16 } from "snarkjs";

/**
 * Receives the circuit inputs and the addresses of the compiled circuit (wasm) and proving key
 * (zkey), and posts back either the Groth16 proof (the proof system the circuit uses) or an error
 * message.
 */
self.onmessage = async ({
  data,
}: MessageEvent<{ input: Record<string, string | string[]>; wasm: string; zkey: string }>) => {
  try {
    const { proof } = await groth16.fullProve(data.input, data.wasm, data.zkey);
    self.postMessage({ proof });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "Proof failed." });
  }
};
