import { Router } from "express";
import type { AppContext } from "../context.ts";
import { asyncRoute } from "../http/errors.ts";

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
    const requested = Number(req.query.limit ?? DEFAULT_ACTIVITY);
    const limit = Number.isInteger(requested)
      ? Math.min(Math.max(requested, 1), MAX_ACTIVITY)
      : DEFAULT_ACTIVITY;
    res.json({ items: ledger.activity.recent(limit) });
  });

  router.get("/ledger/stream", stream.handle);

  return router;
}
