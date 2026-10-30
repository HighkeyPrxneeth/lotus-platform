/**
 * Browser-facing surface of @lotus/zk used by the patient vault. Declared here (and mapped via
 * tsconfig `paths`) so the web typecheck does not depend on how the package itself is typed.
 */
declare module "@lotus/zk" {
  export function newPatientSecret(): bigint;
  export function commitmentAt(secret: bigint | string, index: number): bigint;
  export function nullifierHash(
    secret: bigint | string,
    externalNullifier: bigint | string,
  ): bigint;
  export function newPermit(): { permitSecret: string; holderCommit: string };
  export function proveMembership(request: {
    snarkjs: unknown;
    wasm: string | Uint8Array;
    zkey: string | Uint8Array;
    secret: bigint | string;
    index: number;
    leaves: readonly (bigint | string)[];
    leafIndex: number;
    externalNullifier: bigint | string;
    signalHash: bigint | string;
  }): Promise<{ root: bigint; nullifierHash: bigint; proof: unknown; publicSignals: string[] }>;
  export function splitSecret(
    secret: bigint | string,
    options?: { shares?: number; threshold?: number },
  ): Promise<string[]>;
  export function recoverSecret(shares: string[]): Promise<bigint>;

  export interface MerklePath {
    root: bigint;
    depth: number;
    pathElements: bigint[];
    pathIndices: number[];
  }

  export class LotMerkleTree {
    constructor(leaves?: Array<bigint | string>);
    readonly root: bigint;
    path(leafIndex: number): MerklePath;
  }
}
