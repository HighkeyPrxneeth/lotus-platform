import { fail } from "../errors.ts";
import { isRole, type Actor, type Organization } from "../model.ts";
import { optionalString, requireRole, text, wholeNumber } from "../validation.ts";
import type { CommandContext, CommandResult } from "./context.ts";

export async function createOrganization({
  tx,
  actor,
  payload: p,
  requestId,
}: CommandContext): Promise<CommandResult> {
  requireRole(actor, "operator");
  const type = text(p.type, "Organization type");
  fail(isRole(type) && type !== "operator", "INVALID_ROLE", "Choose a business organization type.");
  const organization: Organization = {
    id: requestId,
    name: text(p.name, "Organization name"),
    type,
    region: wholeNumber(p.region || 0),
    facility: text(p.facility || "Main facility", "Facility"),
    active: true,
  };
  tx.put(`org:${organization.id}`, organization);
  tx.event("OrganizationCreated", { orgId: organization.id });
  return { organization };
}

export async function registerActor({
  tx,
  actor,
  payload: p,
}: CommandContext): Promise<CommandResult> {
  requireRole(actor, "operator");
  const role = p.role;
  fail(isRole(role), "INVALID_ROLE", "Unknown role.");
  const organization = p.orgId ? await tx.get<Organization>(`org:${p.orgId}`) : null;
  fail(
    role === "operator" || role === "auditor" || organization?.type === role,
    "INVALID_ORGANIZATION",
    "Role must match the approved organization.",
  );
  const registered: Actor = {
    id: text(p.id, "Actor ID"),
    orgId: optionalString(p.orgId, "Organization ID"),
    role,
    name: text(p.name, "Actor name"),
    active: true,
  };
  fail(!(await tx.get(`actor:${registered.id}`)), "ACTOR_EXISTS", "Actor already registered.");
  tx.put(`actor:${registered.id}`, registered);
  return { actor: registered };
}

export async function revokeActor({
  tx,
  actor,
  payload: p,
}: CommandContext): Promise<CommandResult> {
  requireRole(actor, "operator");
  fail(p.id !== actor.id, "FORBIDDEN", "You cannot revoke your current operator access.");
  const revoked = await tx.get<Actor>(`actor:${p.id}`);
  fail(revoked, "NOT_FOUND", "Actor not found.", 404);
  revoked.active = false;
  tx.put(`actor:${revoked.id}`, revoked);
  tx.event("ActorRevoked", { actorId: revoked.id });
  return { actor: revoked };
}
