// Staff invitations: the operator invites someone to an organization, and that person opens
// the link, chooses a password and joins, which registers them on the ledger and signs
// them in.
import { randomBytes } from "node:crypto";
import { Router } from "express";
import { DomainError } from "@lotus/domain";
import type { AppContext } from "../context.ts";
import {
  authenticated,
  operatorOnly,
  startSession,
  userView,
  type StaffUser,
  type UserRow,
} from "../http/auth.ts";
import { asyncRoute } from "../http/errors.ts";
import { boundedText, hashPassword, normalizeEmail, sha256 } from "../http/validation.ts";
import type { ActorRole, Organization } from "../types.ts";

/** An invitation link works for 7 days. */
const INVITATION_TTL_MS = 7 * 86_400_000;

interface InvitationRow {
  hash: string;
  email: string;
  name: string;
  role: ActorRole;
  orgId: string | null;
  expires: number;
  used: number;
}

/**
 * A new staff member, as registered on the ledger and saved as an account. It is a type alias, not
 * an interface, because it is passed as a command payload (`Record<string, unknown>`), and only a
 * type alias can be assigned to that.
 */
type NewMember = {
  id: string;
  email: string;
  name: string;
  role: ActorRole;
  orgId: string | null;
};

/**
 * Staff onboarding. Only a token's hash is stored, and a token is claimed atomically
 * before the ledger registers the actor, so two joins cannot both succeed.
 */
export function invitationRoutes({ config, db, ledger }: AppContext): Router {
  const router = Router();
  /** The unused, unexpired invitation for a link token, looked up by the token's hash. */
  const findOpen = (token: string) =>
    db
      .prepare("SELECT * FROM invitations WHERE hash=? AND used=0 AND expires>?")
      .get(sha256(token), Date.now()) as InvitationRow | undefined;
  const expired = () =>
    new DomainError("INVITATION_EXPIRED", "Invitation is unavailable or expired.", 404);

  /** The active operator, who registers every new staff member on the ledger. */
  const activeOperator = () => {
    const operator = userView(
      db.prepare("SELECT * FROM users WHERE role='operator' AND active=1 LIMIT 1").get() as
        UserRow | undefined,
    );
    if (!operator) throw new DomainError("SETUP_REQUIRED", "Complete first-run setup first.", 409);
    return operator;
  };

  /**
   * Marks the invitation used. The UPDATE only changes a row that is still unused, so when
   * two joins race, exactly one of them claims it.
   */
  const claimInvitation = (hash: string) => {
    const claimed = db.prepare("UPDATE invitations SET used=1 WHERE hash=? AND used=0").run(hash);
    if (!claimed.changes)
      throw new DomainError("INVITATION_USED", "This invitation was already accepted.", 409);
  };

  /**
   * Registers the member on the ledger, gives them a Fabric identity when the ledger needs
   * one, and creates their account. If any step fails the invitation is released, so the
   * same link can be tried again; the fixed request id makes that retry safe on the ledger.
   */
  const registerMember = async (
    operator: StaffUser,
    user: NewMember,
    passwordHash: string,
    invitationHash: string,
  ) => {
    try {
      await ledger.run(operator, "registerActor", user, `invite_${invitationHash}`);
      await ledger.enrollIdentity(operator, user);
      db.prepare("INSERT INTO users(id,email,name,role,orgId,password) VALUES(?,?,?,?,?,?)").run(
        user.id,
        user.email,
        user.name,
        user.role,
        user.orgId,
        passwordHash,
      );
    } catch (error) {
      db.prepare("UPDATE invitations SET used=0 WHERE hash=?").run(invitationHash);
      throw error;
    }
  };

  router.post(
    "/invitations",
    authenticated,
    operatorOnly,
    asyncRoute(async (req, res) => {
      const { orgId, role, email, name } = req.body;
      const org = await ledger.get<Organization>(`org:${orgId}`);
      if (!org || org.type !== role)
        throw new DomainError(
          "INVALID_ORGANIZATION",
          "Choose an organization matching the staff role.",
        );
      // Only the token's hash is stored; the token itself exists only in the link.
      const token = randomBytes(32).toString("hex");
      const expiresAt = Date.now() + INVITATION_TTL_MS;
      db.prepare("INSERT INTO invitations VALUES(?,?,?,?,?,?,0)").run(
        sha256(token),
        normalizeEmail(email),
        boundedText(name, 180, "Staff member"),
        role,
        orgId,
        expiresAt,
      );
      res.status(201).json({ url: `/join?invite=${token}`, expiresAt });
    }),
  );

  router.get(
    "/invitations",
    authenticated,
    operatorOnly,
    asyncRoute(async (_req, res) => {
      const pending = db
        .prepare(
          "SELECT email,name,role,orgId,expires FROM invitations WHERE used=0 AND expires>? ORDER BY expires",
        )
        .all(Date.now());
      res.json({ pending });
    }),
  );

  // No sign-in needed: the join page shows who the invitation is for.
  router.get(
    "/invitations/:token",
    asyncRoute(async (req, res) => {
      const invitation = findOpen(String(req.params.token));
      if (!invitation) throw expired();
      res.json({ name: invitation.name, email: invitation.email, role: invitation.role });
    }),
  );

  router.post(
    "/join",
    asyncRoute(async (req, res) => {
      const invitation = findOpen(String(req.body.token));
      if (!invitation) throw expired();
      if (db.prepare("SELECT id FROM users WHERE email=?").get(invitation.email))
        throw new DomainError("EMAIL_EXISTS", "A staff account already uses that email.", 409);
      // The id comes from the invitation, so a retried join registers the same actor.
      const user = {
        id: `member_${invitation.hash.slice(0, 32)}`,
        email: invitation.email,
        name: invitation.name,
        role: invitation.role,
        orgId: invitation.orgId,
      };
      const passwordHash = hashPassword(req.body.password);
      const operator = activeOperator();
      claimInvitation(invitation.hash);
      await registerMember(operator, user, passwordHash, invitation.hash);
      res.status(201).json(startSession(db, res, user, config.secureCookies));
    }),
  );

  return router;
}
