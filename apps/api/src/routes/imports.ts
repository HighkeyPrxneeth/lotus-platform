/**
 * Recall notice imports for the safety authority: fetch current notices from openFDA (the
 * US Food and Drug Administration's public data service), match each to lots on the
 * ledger, and keep a record of every import.
 */
import { randomUUID } from "node:crypto";
import { Router } from "express";
import { DomainError } from "@lotus/domain";
import { requireRole, type AppContext } from "../context.ts";
import { authenticated } from "../http/auth.ts";
import { asyncRoute, sendError } from "../http/errors.ts";
import { sha256 } from "../http/validation.ts";
import { exactLots, fetchOngoingRecalls, type EnforcementEvent } from "../services/openfda.ts";

const MAX_IMPORT_EVENTS = 100;

/** Official recall notices for safety staff: fetch from openFDA, match to lots, keep a record. */
export function importRoutes({ db, ledger }: AppContext): Router {
  const router = Router();

  router.post(
    "/imports/fetch",
    authenticated,
    asyncRoute(async (req, res) => {
      requireRole(req.user, ["regulator"], "Safety authority access required.");
      res.json(await fetchOngoingRecalls());
    }),
  );

  router.post(
    "/imports",
    authenticated,
    asyncRoute(async (req, res) => {
      const user = requireRole(req.user, ["regulator"], "Regulator access required.");
      const input = req.body.events as EnforcementEvent[];
      if (!Array.isArray(input) || input.length > MAX_IMPORT_EVENTS)
        throw new DomainError("INVALID_IMPORT", "Import up to 100 source notices.");
      const { lots } = await ledger.snapshot(user);
      // A notice either names lots exactly ("exact-candidates") or matches none ("unresolved").
      // The digest records exactly which notice text the match was made from.
      const items = input.map((event) => {
        const lotIds = exactLots(lots, event).map((lot) => lot.id);
        return {
          source: event,
          sourceDigest: sha256(JSON.stringify(event)),
          lotIds,
          status: lotIds.length ? "exact-candidates" : "unresolved",
        };
      });
      const id = randomUUID();
      db.prepare("INSERT INTO imports VALUES(?,?,?)").run(
        id,
        JSON.stringify({ id, items }),
        Date.now(),
      );
      res.status(201).json({ id, items });
    }),
  );

  router.get("/imports", authenticated, (req, res) => {
    if (req.user?.role !== "regulator")
      return sendError(res, 403, "FORBIDDEN", "Regulator access required.");
    const rows = db.prepare("SELECT value FROM imports ORDER BY at DESC").all() as {
      value: string;
    }[];
    res.json({ imports: rows.map((row) => JSON.parse(row.value)) });
  });

  return router;
}
