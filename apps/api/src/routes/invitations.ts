import { randomBytes } from "node:crypto";
import { Router } from "express";
import { DomainError } from "@lotus/domain";
import type { AppContext } from "../context.ts";
import { authenticated, operatorOnly, startSession, userView, type UserRow } from "../http/auth.ts";
import { asyncRoute } from "../http/errors.ts";
import { boundedText, hashPassword, normalizeEmail, sha256 } from "../http/validation.ts";
import type { ActorRole, Organization } from "../domain/types.ts";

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
 * Staff onboarding. Only a token's hash is stored, and a token is claimed atomically
 * before the ledger registers the actor, so two joins cannot both succeed.
 */
export function invitationRoutes({ config, db, ledger }: AppContext): Router {
  const router = Router();
  const findOpen = (token: string) =>
    db
      .prepare("SELECT * FROM invitations WHERE hash=? AND used=0 AND expires>?")
      .get(sha256(token), Date.now()) as InvitationRow | undefined;
  const expired = () =>
    new DomainError("INVITATION_EXPIRED", "Invitation is unavailable or expired.", 404);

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
      const user = {
        id: `member_${invitation.hash.slice(0, 32)}`,
        email: invitation.email,
        name: invitation.name,
        role: invitation.role,
        orgId: invitation.orgId,
      };
      const password = hashPassword(req.body.password);
      const operator = userView(
        db.prepare("SELECT * FROM users WHERE role='operator' AND active=1 LIMIT 1").get() as
          UserRow | undefined,
      );
      if (!operator)
        throw new DomainError("SETUP_REQUIRED", "Complete first-run setup first.", 409);
      const claimed = db
        .prepare("UPDATE invitations SET used=1 WHERE hash=? AND used=0")
        .run(invitation.hash);
      if (!claimed.changes)
        throw new DomainError("INVITATION_USED", "This invitation was already accepted.", 409);
      try {
        await ledger.run(operator, "registerActor", user, `invite_${invitation.hash}`);
        await ledger.enrollIdentity(operator, user);
        db.prepare("INSERT INTO users(id,email,name,role,orgId,password) VALUES(?,?,?,?,?,?)").run(
          user.id,
          user.email,
          user.name,
          user.role,
          user.orgId,
          password,
        );
      } catch (error) {
        db.prepare("UPDATE invitations SET used=0 WHERE hash=?").run(invitation.hash);
        throw error;
      }
      res.status(201).json(startSession(db, res, user, config.secureCookies));
    }),
  );

  return router;
}
