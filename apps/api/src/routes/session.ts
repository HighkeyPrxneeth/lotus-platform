/**
 * Staff sessions: what the web app asks on load (who is signed in, which ledger is running,
 * whether setup is still needed), first-run operator setup, sign-in and sign-out.
 */
import { Router } from "express";
import { DomainError } from "@lotus/domain";
import type { AppContext } from "../context.ts";
import { endSession, startSession, type UserRow } from "../http/auth.ts";
import { asyncRoute } from "../http/errors.ts";
import { boundedText, hashPassword, normalizeEmail, passwordMatches } from "../http/validation.ts";

/** This computer's own addresses (IPv4, IPv6, and IPv4 written as IPv6). */
const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

/** Session discovery, first-run operator setup, sign-in and sign-out. */
export function sessionRoutes({ config, db, ledger }: AppContext): Router {
  const router = Router();
  const hasUsers = () => Boolean(db.prepare("SELECT id FROM users LIMIT 1").get());

  router.get("/session", (req, res) => {
    res.json({
      user: req.user,
      csrf: req.staffSession?.csrf || null,
      setupRequired: !hasUsers(),
      ledger: ledger.mode,
      transport: ledger.transport,
      network: ledger.options.network,
      sandbox: config.sandbox,
    });
  });

  router.post(
    "/setup",
    asyncRoute(async (req, res) => {
      if (hasUsers()) throw new DomainError("SETUP_COMPLETE", "An operator already exists.", 409);
      // The first operator can only be created from this computer, never over the network.
      if (!LOOPBACK.has(req.socket.remoteAddress ?? ""))
        throw new DomainError(
          "LOCAL_SETUP_ONLY",
          "Initial setup must be completed on this computer.",
          403,
        );
      const email = normalizeEmail(req.body.email);
      const name = boundedText(req.body.name, 180, "Workspace operator");
      const password = hashPassword(req.body.password);
      const id = await ledger.prepareOperatorSetup();
      // Checked again: another setup request may have finished while the ledger was answering.
      if (hasUsers()) throw new DomainError("SETUP_COMPLETE", "An operator already exists.", 409);
      const user = { id, email, name, role: "operator" as const, orgId: null };
      db.prepare("INSERT INTO users(id,email,name,role,orgId,password) VALUES(?,?,?,?,?,?)").run(
        id,
        email,
        name,
        "operator",
        null,
        password,
      );
      await ledger.recordActor({ ...user, active: true });
      res.status(201).json(startSession(db, res, user, config.secureCookies));
    }),
  );

  router.post(
    "/login",
    asyncRoute(async (req, res) => {
      const user = db
        .prepare("SELECT * FROM users WHERE email=? AND active=1")
        .get(normalizeEmail(req.body.email)) as UserRow | undefined;
      if (!user || !passwordMatches(req.body.password, user.password))
        throw new DomainError("INVALID_LOGIN", "Email or password is incorrect.", 401);
      res.json(startSession(db, res, user, config.secureCookies));
    }),
  );

  router.post("/logout", (req, res) => {
    endSession(db, res, req.staffSession);
    res.json({ ok: true });
  });

  return router;
}
