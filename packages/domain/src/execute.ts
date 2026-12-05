// The single front door of the engine: every ledger backend calls `execute` to run a command, so
// request-id handling, caller checks and the all-or-nothing save happen in one place.
import { COMMANDS, type ExecuteOptions } from "./commands/index.ts";
import { fail } from "./errors.ts";
import { contentHash } from "./keys.ts";
import type { Actor, ActorIdentity, CommandReceipt, CommandRecord, Organization } from "./model.ts";
import { WorkingState, type CommandStore } from "./state.ts";
import type { Payload } from "./validation.ts";

/**
 * Request ids are 8 to 100 letters, digits, "_" or "-", which keeps them safe inside ledger keys.
 */
const REQUEST_ID = /^[a-zA-Z0-9_-]{8,100}$/;

/**
 * Runs one command atomically and returns its receipt.
 *
 * Commands are idempotent by `requestId`: repeating a request with identical content returns the
 * stored receipt, while reusing the id for different content is rejected. The actor and its
 * organization must be registered and active. All writes, including the command record, are
 * staged and flushed only after the handler succeeds.
 */
export async function execute(
  repo: CommandStore,
  actor: ActorIdentity,
  command: string,
  payload: Payload,
  requestId: string,
  options: ExecuteOptions,
): Promise<CommandReceipt> {
  fail(REQUEST_ID.test(requestId), "INVALID_REQUEST_ID", "A unique request ID is required.");
  const state = new WorkingState(repo);
  // A fingerprint of who asked for what, to tell a genuine retry from a reused id.
  const digest = contentHash({
    actor: { id: actor.id, orgId: actor.orgId, role: actor.role },
    command,
    payload,
  });
  const stored = await state.get<CommandRecord>(`command:${requestId}`);
  if (stored) {
    fail(
      stored.digest === digest,
      "IDEMPOTENCY_CONFLICT",
      "That request ID already belongs to different content.",
      409,
    );
    return stored.result;
  }
  await requireActiveCaller(state, actor);
  const now = options.now;
  // Object.hasOwn ignores names every object inherits, such as "constructor": those are not
  // commands.
  fail(Object.hasOwn(COMMANDS, command), "UNKNOWN_COMMAND", "Unknown operation.");
  const handler = COMMANDS[command]!;
  const result = await handler({ state, actor, payload, requestId, now, options });
  const receipt: CommandReceipt = { ...result, requestId, committedAt: now, events: state.events };
  const record: CommandRecord = { digest, actorId: actor.id, result: receipt };
  state.put(`command:${requestId}`, record);
  await state.flush();
  return receipt;
}

/**
 * The caller must match a registered, active actor exactly (same role and organization as on the
 * ledger), and that organization must be active too. Operators and auditors have no organization.
 */
async function requireActiveCaller(state: WorkingState, actor: ActorIdentity): Promise<void> {
  const registered = await state.get<Actor>(`actor:${actor.id}`);
  fail(
    registered?.active && registered.role === actor.role && registered.orgId === actor.orgId,
    "FORBIDDEN",
    "This actor is not active.",
    403,
  );
  if (actor.orgId)
    fail(
      (await state.get<Organization>(`org:${actor.orgId}`))?.active,
      "FORBIDDEN",
      "This organization is not active.",
      403,
    );
}
