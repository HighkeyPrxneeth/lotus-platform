// Type declaration for the one snarkjs function the web app uses: groth16.fullProve, which builds
// a zero-knowledge proof in the browser from circuit inputs and the circuit's two compiled files.
declare module "snarkjs" {
  export const groth16: {
    fullProve(
      input: Record<string, string | string[]>,
      wasmPath: string,
      zkeyPath: string,
    ): Promise<{ proof: Record<string, unknown>; publicSignals: string[] }>;
  };
}
