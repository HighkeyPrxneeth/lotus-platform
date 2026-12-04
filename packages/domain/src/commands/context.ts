/**
 * What every command handler receives and returns. The ledger backend supplies the settings and
 * the clock in `ExecuteOptions`, and `execute` builds the rest of the `CommandContext`.
 */
import type { ActorIdentity } from "../model.ts";
import type { WorkingState } from "../state.ts";
import type { Payload } from "../validation.ts";

/**
 * Default anonymity floor: the fewest fills a lot's tree must hold before a proof against it is
 * accepted. A patient hiding among fewer than five people is too easy to pick out. The regional
 * release in projections.ts hides small regions by the same rule.
 */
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
  /**
   * Groth16 verification key (artifacts/verification_key.json in @lotus/zk). Groth16 is the
   * zero-knowledge proof system the membership circuit uses; this key checks its proofs.
   */
  verificationKey: unknown;
}

export interface CommandContext {
  /**
   * The command's working view of the ledger: reads and staged writes go through it, and nothing
   * is saved unless the whole command succeeds (see state.ts).
   */
  state: WorkingState;
  actor: ActorIdentity;
  payload: Payload;
  requestId: string;
  now: number;
  options: ExecuteOptions;
}

export type CommandResult = Record<string, unknown>;
export type CommandHandler = (context: CommandContext) => Promise<CommandResult>;
