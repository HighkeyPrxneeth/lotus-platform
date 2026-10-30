import type { CommandHandler } from "./context.ts";
import { quarantine, receive, ship, shrinkage } from "./custody.ts";
import { dispense, dispenseBatch } from "./dispense.ts";
import { registerDocument } from "./documents.ts";
import { registerLot } from "./lots.ts";
import { createOrganization, registerActor, revokeActor } from "./organizations.ts";
import { issuePermit, transferPermit } from "./permits.ts";
import { recall } from "./recalls.ts";
import { acknowledge, report } from "./signals.ts";

/** Every command `execute` accepts, by the name clients send. */
export const COMMANDS: Readonly<Record<string, CommandHandler>> = Object.freeze({
  createOrganization,
  registerActor,
  revokeActor,
  registerDocument,
  registerLot,
  ship,
  receive,
  shrinkage,
  quarantine,
  issuePermit,
  transferPermit,
  dispense,
  dispenseBatch,
  recall,
  report,
  acknowledge,
});

export type { CommandContext, CommandHandler, CommandResult, ExecuteOptions } from "./context.ts";
