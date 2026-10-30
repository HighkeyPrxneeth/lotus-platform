import { constants, createDecipheriv, privateDecrypt } from "node:crypto";
import { Router } from "express";
import { DomainError } from "@lotus/domain";
import { requireRole, type AppContext } from "../context.ts";
import { actorOf, authenticated } from "../http/auth.ts";
import { asyncRoute } from "../http/errors.ts";
import { sha256 } from "../http/validation.ts";

/** Envelope a patient's browser builds: an AES-GCM body under an RSA-OAEP wrapped key. */
interface ReportEnvelope {
  key: string;
  iv: string;
  data: string;
}

/** Signed dispense receipts for pharmacies and decrypted side-effect reports for safety staff. */
export function receiptRoutes({ db, ledger, vault, keys, signReceipt }: AppContext): Router {
  const router = Router();

  router.get(
    "/receipts/:id",
    authenticated,
    asyncRoute(async (req, res) => {
      const user = requireRole(req.user, ["pharmacy"], "Pharmacy access is required.");
      const record = (await ledger.snapshot(user)).receipts.find((r) => r.id === req.params.id);
      if (!record)
        throw new DomainError("NOT_FOUND", "This receipt is outside your pharmacy scope.", 404);
      res.json({ receipt: signReceipt(record) });
    }),
  );

  router.get(
    "/reports/:id",
    authenticated,
    asyncRoute(async (req, res) => {
      const user = requireRole(
        req.user,
        ["regulator"],
        "Only authorized safety staff can decrypt reports.",
      );
      const report = (await ledger.snapshot(actorOf(user))).reports.find(
        (r) => r.id === req.params.id,
      );
      const row =
        report &&
        (db.prepare("SELECT * FROM documents WHERE id=?").get(report.documentId) as
          { bytes: Uint8Array } | undefined);
      if (!report || !row) throw new DomainError("NOT_FOUND", "Report unavailable.", 404);
      const encoded = vault.open(row.bytes);
      if (sha256(encoded) !== report.digest)
        throw new DomainError("DIGEST_MISMATCH", "Report integrity check failed.", 500);
      const envelope = JSON.parse(encoded.toString()) as ReportEnvelope;
      const key = privateDecrypt(
        { key: keys.safetyPrivate, oaepHash: "sha256", padding: constants.RSA_PKCS1_OAEP_PADDING },
        Buffer.from(envelope.key, "base64"),
      );
      const cipher = Buffer.from(envelope.data, "base64");
      const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(envelope.iv, "base64"));
      decipher.setAuthTag(cipher.subarray(-16));
      const text = Buffer.concat([
        decipher.update(cipher.subarray(0, -16)),
        decipher.final(),
      ]).toString();
      res.json({ report, text });
    }),
  );

  return router;
}
