/** Proof topic and signal helpers shared with the chaincode (@lotus/domain/crypto). */
declare module "@lotus/domain/crypto" {
  export const FIELD: bigint;
  export function topic(network: string, kind: string, scope: string): string;
  export function signal(kind: string, value: number, digest?: string): string;
  export function canonical(value: unknown): string;
}
