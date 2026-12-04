/**
 * Public, read-only views of the ledger: its health, its recent activity, and a live stream
 * of both for the indicator in the web app.
 */
import { Router } from "express";
import type { AppContext } from "../context.ts";
import { asyncRoute } from "../http/errors.ts";

/** Activity items returned when no valid limit is asked for. */
const DEFAULT_ACTIVITY = 25;
const MAX_ACTIVITY = 100;

/** Public, read-only ledger endpoints behind the live ledger indicator. */
export function ledgerRoutes({ ledger, stream, readStatus }: AppContext): Router {
  const router = Router();

  router.get(
    "/ledger/status",
    asyncRoute(async (_req, res) => {
      res.json(await readStatus());
    }),
  );

  router.get("/ledger/activity", (req, res) => {
    // A whole-number limit is clamped to 1..MAX_ACTIVITY; anything else gets the default.
    const requested = Number(req.query.limit ?? DEFAULT_ACTIVITY);
    const limit = Number.isInteger(requested)
      ? Math.min(Math.max(requested, 1), MAX_ACTIVITY)
      : DEFAULT_ACTIVITY;
    res.json({ items: ledger.activity.recent(limit) });
  });

  // Server-sent events: one long-lived response the server keeps writing updates to.
  router.get("/ledger/stream", stream.handle);

  return router;
}
