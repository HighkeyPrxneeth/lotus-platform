import { randomUUID } from "node:crypto";
import { Router } from "express";
import { DomainError } from "@lotus/domain";
import type { AppContext } from "../context.ts";
import type { Recall } from "../domain/types.ts";
import { actorOf, authenticated } from "../http/auth.ts";
import { asyncRoute } from "../http/errors.ts";
import {
  CLASSIFICATION,
  exactLots,
  sameProductLots,
  type EnforcementEvent,
} from "../services/openfda.ts";

/**
 * Replays a real openFDA recall notice against staged lots. Available only in the
 * isolated sandbox, and only to safety staff; it recalls exact lot matches only.
 */
export function sandboxRoutes({ config, ledger }: AppContext): Router {
  const router = Router();

  router.post(
    "/sandbox/replay",
    authenticated,
    asyncRoute(async (req, res) => {
      if (!config.sandbox || req.user?.role !== "regulator")
        throw new DomainError(
          "SANDBOX_ONLY",
          "Recall replay is available only to a safety account in the isolated sandbox.",
          403,
        );
      const user = actorOf(req.user);
      const event = req.body.event as EnforcementEvent | undefined;
      const { lots } = await ledger.snapshot(user);
      const exact = exactLots(lots, event);
      if (!exact.length)
        throw new DomainError(
          "UNRESOLVED_SCOPE",
          "No exact staged product and lot match. Nothing was recalled.",
        );
      const classification = CLASSIFICATION[String(event?.classification)];
      if (!classification)
        throw new DomainError("INVALID_CLASSIFICATION", "Source classification is unresolved.");
      const recalled: (Recall | undefined)[] = [];
      for (const lot of exact.filter((l) => !l.recallId)) {
        const result = await ledger.run(
          user,
          "recall",
          {
            lotId: lot.id,
            classification,
            reason: String(event?.reason_for_recall || event?.recall_number),
            instructions: String(
              req.body.instructions ||
                "Read the source notice and contact your pharmacy or prescriber.",
            ),
            fromSignal: false,
          },
          randomUUID(),
        );
        recalled.push(result.recall);
      }
      const records = (list: typeof lots) => list.reduce((n, lot) => n + lot.dispenseRecords, 0);
      res.json({
        recalled,
        matchedLots: exact.length,
        exactRecords: records(exact),
        productRecords: records(sameProductLots(lots, event)),
      });
    }),
  );

  return router;
}
