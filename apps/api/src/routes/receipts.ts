/**
 * Two read routes for staff: a pharmacy fetches a signed copy of one of its dispense
 * receipts, and the safety authority decrypts an anonymous side-effect report.
 */
import { constants, createDecipheriv, privateDecrypt, type KeyObject } from "node:crypto";
import { Router } from "express";
import { DomainError } from "@lotus/domain";
import { requireRole, type AppContext } from "../context.ts";
import { actorOf, authenticated } from "../http/auth.ts";
import { asyncRoute } from "../http/errors.ts";
import { sha256 } from "../http/validation.ts";

/**
 * The envelope a patient's browser builds, every field base64: `data` is the report text
 * encrypted with a one-time AES-GCM key, `iv` is that encryption's nonce, and `key` is the
 * AES key itself, encrypted with RSA-OAEP to the safety authority's public key.
 */
interface ReportEnvelope {
  key: string;
  iv: string;
  data: string;
}

/**
 * Opens a report envelope with the safety authority's private key. The browser's Web Crypto
 * appends GCM's 16-byte authentication tag (which proves the text was not altered) to the
 * end of the ciphertext, so it is split off here.
 */
function decryptReport(envelope: ReportEnvelope, safetyPrivate: KeyObject): string {
  const aesKey = privateDecrypt(
    { key: safetyPrivate, oaepHash: "sha256", padding: constants.RSA_PKCS1_OAEP_PADDING },
    Buffer.from(envelope.key, "base64"),
  );
  const ciphertext = Buffer.from(envelope.data, "base64");
  const decipher = createDecipheriv("aes-256-gcm", aesKey, Buffer.from(envelope.iv, "base64"));
  decipher.setAuthTag(ciphertext.subarray(-16));
  return Buffer.concat([decipher.update(ciphertext.subarray(0, -16)), decipher.final()]).toString();
}

/** Signed dispense receipts for pharmacies and decrypted side-effect reports for safety staff. */
export function receiptRoutes({ db, ledger, vault, keys, signReceipt }: AppContext): Router {
  const router = Router();

  router.get(
    "/receipts/:id",
    authenticated,
    asyncRoute(async (req, res) => {
      const user = requireRole(req.user, ["pharmacy"], "Pharmacy access is required.");
      // The snapshot only holds this pharmacy's own receipts.
      const record = (await ledger.snapshot(user)).receipts.find(
        (receipt) => receipt.id === req.params.id,
      );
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
        (candidate) => candidate.id === req.params.id,
      );
      // The ledger holds the report's digest; the encrypted envelope is in the documents table.
      const row = report
        ? (db.prepare("SELECT * FROM documents WHERE id=?").get(report.documentId) as
            { bytes: Uint8Array } | undefined)
        : undefined;
      if (!report || !row) throw new DomainError("NOT_FOUND", "Report unavailable.", 404);
      const encoded = vault.open(row.bytes);
      if (sha256(encoded) !== report.digest)
        throw new DomainError("DIGEST_MISMATCH", "Report integrity check failed.", 500);
      const envelope = JSON.parse(encoded.toString()) as ReportEnvelope;
      const text = decryptReport(envelope, keys.safetyPrivate);
      res.json({ report, text });
    }),
  );

  return router;
}
