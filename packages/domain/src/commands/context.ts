import type { ActorIdentity } from "../model.ts";
import type { WorkingState } from "../state.ts";
import type { Payload } from "../validation.ts";

/** Matches the regional release rule: fewer than five records is too few to hide among. */
export const ANONYMITY_FLOOR = 5;

/** Per-network settings plus the transaction clock, supplied by the ledger backend. */
export interface ExecuteOptions {
  /** Transaction time in Unix seconds; the engine never reads a clock itself. */
  now: number;
  network: string;
  /** Number of anonymous reports on one lot that raises a safety signal. */
  signalThreshold: number;
  /** Fewest records a lot's tree must hold before a proof against it is accepted. */
  anonymityFloor: number;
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
