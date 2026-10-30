import type { ActorIdentity } from "../model.ts";
import type { WorkingState } from "../state.ts";
import type { Payload } from "../validation.ts";

/** Per-network settings plus the transaction clock, supplied by the ledger backend. */
export interface ExecuteOptions {
  /** Transaction time in Unix seconds; the engine never reads a clock itself. */
  now: number;
  network: string;
  /** Number of anonymous reports on one lot that raises a safety signal. */
  signalThreshold: number;
  /** Groth16 verification key (artifacts/verification_key.json in @lotus/zk). */
  verificationKey: unknown;
}

export interface CommandContext {
  tx: WorkingState;
  actor: ActorIdentity;
  payload: Payload;
  requestId: string;
  now: number;
  options: ExecuteOptions;
}

export type CommandResult = Record<string, unknown>;
export type CommandHandler = (context: CommandContext) => Promise<CommandResult>;
