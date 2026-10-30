import { COMMANDS, type ExecuteOptions } from "./commands/index.ts";
import { fail } from "./errors.ts";
import { contentHash } from "./keys.ts";
import type { Actor, ActorIdentity, CommandReceipt, CommandRecord, Organization } from "./model.ts";
import { WorkingState, type CommandStore } from "./state.ts";
import type { Payload } from "./validation.ts";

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
  fail(
    /^[a-zA-Z0-9_-]{8,100}$/.test(requestId),
    "INVALID_REQUEST_ID",
    "A unique request ID is required.",
  );
  const tx = new WorkingState(repo);
  const digest = contentHash({
    actor: { id: actor.id, orgId: actor.orgId, role: actor.role },
    command,
    payload,
  });
  const stored = await tx.get<CommandRecord>(`command:${requestId}`);
  if (stored) {
    fail(
      stored.digest === digest,
      "IDEMPOTENCY_CONFLICT",
      "That request ID already belongs to different content.",
      409,
    );
    return stored.result;
  }
  const registered = await tx.get<Actor>(`actor:${actor.id}`);
  fail(
    registered?.active && registered.role === actor.role && registered.orgId === actor.orgId,
    "FORBIDDEN",
    "This actor is not active.",
    403,
  );
  if (actor.orgId)
    fail(
      (await tx.get<Organization>(`org:${actor.orgId}`))?.active,
      "FORBIDDEN",
      "This organization is not active.",
      403,
    );
  const now = options.now;
  fail(Object.hasOwn(COMMANDS, command), "UNKNOWN_COMMAND", "Unknown operation.");
  const handler = COMMANDS[command]!;
  const result = await handler({ tx, actor, payload, requestId, now, options });
  const receipt: CommandReceipt = { ...result, requestId, committedAt: now, events: tx.events };
  const record: CommandRecord = { digest, actorId: actor.id, result: receipt };
  tx.put(`command:${requestId}`, record);
  await tx.flush();
  return receipt;
}
