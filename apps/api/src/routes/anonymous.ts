import { randomUUID } from "node:crypto";
import { Router } from "express";
import { DomainError } from "@lotus/domain";
import type { AppContext } from "../context.ts";
import { asyncRoute } from "../http/errors.ts";
import { sha256 } from "../http/validation.ts";
import { RELAY_ACTOR } from "../ledger/local.ts";

const MAX_ENVELOPE_LENGTH = 100_000;
const COMMAND_BY_KIND: Record<string, string> = { report: "report", ack: "acknowledge" };

/**
 * The anonymous relay. Patients submit zero-knowledge proofs without a session; the
 * relay actor signs for them, so the ledger never learns which browser sent a proof.
 * Report narratives are uploaded first as encrypted envelopes and bound by digest.
 */
export function anonymousRoutes({ db, ledger, vault }: AppContext): Router {
  const router = Router();

  router.post(
    "/anonymous/upload",
    asyncRoute(async (req, res) => {
      const encoded = JSON.stringify(req.body.envelope);
      if (!req.body.envelope || encoded.length > MAX_ENVELOPE_LENGTH)
        throw new DomainError("INVALID_REPORT", "Encrypted report is invalid or too large.");
      const id = randomUUID();
      const bytes = Buffer.from(encoded);
      const digest = sha256(bytes);
      db.prepare("INSERT INTO documents VALUES(?,?,?,?,?,?,?,?)").run(
        id,
        null,
        "Encrypted side-effect report",
        "application/json",
        digest,
        vault.seal(bytes),
        1,
        Date.now(),
      );
      res.status(201).json({ id, digest });
    }),
  );

  router.post(
    "/anonymous/:kind",
    asyncRoute(async (req, res) => {
      const command = COMMAND_BY_KIND[String(req.params.kind)];
      if (!command) throw new DomainError("NOT_FOUND", "Endpoint not found.", 404);
      if (command === "report") {
        const upload = db
          .prepare("SELECT id,digest FROM documents WHERE id=? AND anonymous=1")
          .get(String(req.body.documentId)) as { digest: string } | undefined;
        if (!upload || upload.digest !== req.body.reportDigest)
          throw new DomainError(
            "INVALID_REPORT",
            "Encrypted report object does not match the proof.",
          );
      }
      const result = await ledger.run(RELAY_ACTOR, command, req.body, req.body.requestId);
      res.json({ status: "committed", result });
    }),
  );

  return router;
}
