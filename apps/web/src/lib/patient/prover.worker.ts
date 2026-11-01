/** One-shot proving worker: the page stays responsive and memory is freed with the worker. */
import { groth16 } from "snarkjs";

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
