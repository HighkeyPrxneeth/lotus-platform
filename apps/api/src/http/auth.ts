import { randomBytes } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { RequestHandler, Response } from "express";
import type { Actor, ActorRole } from "../domain/types.ts";
import { sendError } from "./errors.ts";
import { sha256 } from "./validation.ts";

export interface StaffUser {
  id: string;
  email: string;
  name: string;
  role: ActorRole;
  orgId: string | null;
}

export interface UserRow extends StaffUser {
  password: string;
  active: number;
}

export interface SessionRow {
  hash: string;
  userId: string;
  csrf: string;
  expires: number;
}

declare module "express-serve-static-core" {
  interface Request {
    user: StaffUser | null;
    staffSession: SessionRow | null;
  }
}

const SESSION_COOKIE = "lotus_session";
const SESSION_TTL_MS = 8 * 3600_000;
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export const userView = (user: StaffUser | null | undefined): StaffUser | null =>
  user
    ? { id: user.id, email: user.email, name: user.name, role: user.role, orgId: user.orgId }
    : null;

/** The staff user as a domain actor. Only call after `authenticated`. */
export const actorOf = (user: StaffUser | null): Actor => {
  if (!user) throw new Error("Route requires an authenticated user.");
  return user;
};

function readSessionCookie(header: string | undefined): string | undefined {
  return header
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`))
    ?.slice(SESSION_COOKIE.length + 1);
}

/**
 * Resolves the staff session from its cookie, then guards state-changing requests:
 * a cross-site Origin is rejected and a signed-in session must echo its CSRF token.
 */
export function sessionMiddleware(db: DatabaseSync): RequestHandler {
  const findSession = db.prepare("SELECT * FROM sessions WHERE hash=? AND expires>?");
  const findUser = db.prepare("SELECT * FROM users WHERE id=? AND active=1");
  return (req, res, next) => {
    const token = readSessionCookie(req.headers.cookie);
    const session = token
      ? ((findSession.get(sha256(token), Date.now()) as SessionRow | undefined) ?? null)
      : null;
    const user = session ? (findUser.get(session.userId) as UserRow | undefined) : undefined;
    req.user = userView(user);
    req.staffSession = session;
    if (!SAFE_METHODS.has(req.method)) {
      const origin = req.get("origin");
      let sameOrigin = true;
      try {
        sameOrigin = !origin || new URL(origin).host === req.get("host");
      } catch {
        sameOrigin = false;
      }
      if (!sameOrigin)
        return sendError(res, 403, "ORIGIN_REJECTED", "Request origin is not allowed.");
      if (session && req.get("x-csrf-token") !== session.csrf)
        return sendError(res, 403, "CSRF_REQUIRED", "Refresh your session before submitting.");
    }
    next();
  };
}

export const authenticated: RequestHandler = (req, res, next) =>
  req.user ? next() : sendError(res, 401, "SIGN_IN_REQUIRED", "Sign in to this workspace.");

export const operatorOnly: RequestHandler = (req, res, next) =>
  req.user?.role === "operator"
    ? next()
    : sendError(res, 403, "FORBIDDEN", "Operator access is required.");

/** Issues a new session cookie and returns the body every sign-in route responds with. */
export function startSession(
  db: DatabaseSync,
  res: Response,
  user: StaffUser,
  secureCookies: boolean,
) {
  const token = randomBytes(32).toString("hex");
  const csrf = randomBytes(24).toString("hex");
  db.prepare("INSERT INTO sessions VALUES(?,?,?,?)").run(
    sha256(token),
    user.id,
    csrf,
    Date.now() + SESSION_TTL_MS,
  );
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: secureCookies,
    maxAge: SESSION_TTL_MS,
    path: "/",
  });
  return { user: userView(user), csrf };
}

export function endSession(db: DatabaseSync, res: Response, session: SessionRow | null) {
  if (session) db.prepare("DELETE FROM sessions WHERE hash=?").run(session.hash);
  res.clearCookie(SESSION_COOKIE, { path: "/" });
}
