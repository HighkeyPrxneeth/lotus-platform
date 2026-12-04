/** Operator commands that manage who is on the network: organizations and their staff actors. */
import { fail } from "../errors.ts";
import { isRole, type Actor, type Organization } from "../model.ts";
import { optionalString, requireRole, text, wholeNumber } from "../validation.ts";
import type { CommandContext, CommandResult } from "./context.ts";

export async function createOrganization({
  state,
  actor,
  payload,
  requestId,
}: CommandContext): Promise<CommandResult> {
  requireRole(actor, "operator");
  const type = text(payload.type, "Organization type");
  fail(isRole(type) && type !== "operator", "INVALID_ROLE", "Choose a business organization type.");
  const organization: Organization = {
    id: requestId,
    name: text(payload.name, "Organization name"),
    type,
    region: wholeNumber(payload.region || 0),
    facility: text(payload.facility || "Main facility", "Facility"),
    active: true,
  };
  state.put(`org:${organization.id}`, organization);
  state.event("OrganizationCreated", { orgId: organization.id });
  return { organization };
}

/**
 * Registers a staff actor. Its role must match its organization's type, except operators and
 * auditors, who oversee the whole network and need no organization.
 */
export async function registerActor({
  state,
  actor,
  payload,
}: CommandContext): Promise<CommandResult> {
  requireRole(actor, "operator");
  const role = payload.role;
  fail(isRole(role), "INVALID_ROLE", "Unknown role.");
  const organization = payload.orgId ? await state.get<Organization>(`org:${payload.orgId}`) : null;
  fail(
    role === "operator" || role === "auditor" || organization?.type === role,
    "INVALID_ORGANIZATION",
    "Role must match the approved organization.",
  );
  const registered: Actor = {
    id: text(payload.id, "Actor ID"),
    orgId: optionalString(payload.orgId, "Organization ID"),
    role,
    name: text(payload.name, "Actor name"),
    active: true,
  };
  fail(!(await state.get(`actor:${registered.id}`)), "ACTOR_EXISTS", "Actor already registered.");
  state.put(`actor:${registered.id}`, registered);
  return { actor: registered };
}

/** Deactivates an actor. An operator can't revoke itself, so it can't lock itself out by mistake. */
export async function revokeActor({
  state,
  actor,
  payload,
}: CommandContext): Promise<CommandResult> {
  requireRole(actor, "operator");
  fail(payload.id !== actor.id, "FORBIDDEN", "You cannot revoke your current operator access.");
  const revoked = await state.get<Actor>(`actor:${payload.id}`);
  fail(revoked, "NOT_FOUND", "Actor not found.", 404);
  revoked.active = false;
  state.put(`actor:${revoked.id}`, revoked);
  state.event("ActorRevoked", { actorId: revoked.id });
  return { actor: revoked };
}
