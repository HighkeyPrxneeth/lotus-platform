// The sandbox recall replay: a safety account takes a real openFDA recall notice and replays
// it against the sandbox's practice lots, to see which lots and how many fills it reaches.
import { randomUUID } from "node:crypto";
import { Router } from "express";
import { DomainError } from "@lotus/domain";
import type { AppContext } from "../context.ts";
import type { Recall } from "../types.ts";
import { actorOf, authenticated } from "../http/auth.ts";
import { asyncRoute } from "../http/errors.ts";
import {
  CLASSIFICATION,
  exactLots,
  sameProductLots,
  type EnforcementEvent,
} from "../services/openfda.ts";

/** How many fills (dispense records) the given lots have between them. */
function totalDispenseRecords(lots: { dispenseRecords: number }[]): number {
  return lots.reduce((total, lot) => total + lot.dispenseRecords, 0);
}

/** The payload of a recall command for one lot, worded from the notice. */
function recallFromNotice(
  lotId: string,
  classification: number,
  event: EnforcementEvent | undefined,
  instructions: unknown,
) {
  return {
    lotId,
    classification,
    // A notice may lack both fields; without this fallback the reason would read "undefined".
    reason: String(
      event?.reason_for_recall || event?.recall_number || "The source notice gives no reason.",
    ),
    instructions: String(
      instructions || "Read the source notice and contact your pharmacy or prescriber.",
    ),
    fromSignal: false,
  };
}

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
      // Lots already under a recall are skipped. Each recall is its own command, one at a time.
      const recalled: (Recall | undefined)[] = [];
      for (const lot of exact.filter((match) => !match.recallId)) {
        const payload = recallFromNotice(lot.id, classification, event, req.body.instructions);
        const result = await ledger.run(user, "recall", payload, randomUUID());
        recalled.push(result.recall);
      }
      // exactRecords counts fills of the recalled lots; productRecords counts fills of every
      // lot of the same product, which a product-wide recall would have reached.
      res.json({
        recalled,
        matchedLots: exact.length,
        exactRecords: totalDispenseRecords(exact),
        productRecords: totalDispenseRecords(sameProductLots(lots, event)),
      });
    }),
  );

  return router;
}
