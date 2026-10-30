import { randomUUID } from "node:crypto";
import { Router } from "express";
import { DomainError } from "@lotus/domain";
import type { AppContext } from "../context.ts";
import type { LedgerDocument } from "../domain/types.ts";
import { actorOf, authenticated } from "../http/auth.ts";
import { asyncRoute } from "../http/errors.ts";
import { sha256 } from "../http/validation.ts";

const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
const MAX_BASE64_LENGTH = 7_500_000;

interface DocumentRow {
  id: string;
  name: string;
  digest: string;
  bytes: Uint8Array;
  anonymous: number;
}

/**
 * Supporting documents. Bytes are sealed with the storage key before they leave this
 * process; with IPFS configured only the ciphertext is pinned there and its CID and
 * digest are committed to the ledger alongside the plaintext digest.
 */
export function documentRoutes({ db, ledger, ipfs, vault }: AppContext): Router {
  const router = Router();

  router.post(
    "/documents",
    authenticated,
    asyncRoute(async (req, res) => {
      const { base64, name, mime, public: isPublic } = req.body;
      if (typeof base64 !== "string" || base64.length > MAX_BASE64_LENGTH)
        throw new DomainError("FILE_TOO_LARGE", "Choose a document under 5 MB.");
      const bytes = Buffer.from(base64, "base64");
      if (!bytes.length || bytes.length > MAX_DOCUMENT_BYTES)
        throw new DomainError("INVALID_DOCUMENT", "Document is empty or too large.");
      const user = actorOf(req.user);
      const id = randomUUID();
      const digest = sha256(bytes);
      const fileName = String(name).slice(0, 180);
      const mimeType = String(mime || "application/octet-stream").slice(0, 100);
      const encrypted = vault.seal(bytes);
      const location = ipfs ? { storage: "ipfs", ...(await ipfs.put(encrypted)) } : {};
      const result = await ledger.run(
        user,
        "registerDocument",
        { id, name: fileName, mime: mimeType, digest, public: isPublic === true, ...location },
        randomUUID(),
      );
      db.prepare("INSERT INTO documents VALUES(?,?,?,?,?,?,?,?)").run(
        id,
        user.orgId,
        fileName,
        mimeType,
        digest,
        encrypted,
        0,
        Date.now(),
      );
      res.status(201).json(result.document);
    }),
  );

  router.get(
    "/documents/:id",
    asyncRoute(async (req, res) => {
      const id = String(req.params.id);
      const row = db.prepare("SELECT * FROM documents WHERE id=?").get(id) as
        DocumentRow | undefined;
      const record = await ledger.get<LedgerDocument>(`document:${id}`, req.user ?? undefined);
      if (!row || row.anonymous || !record)
        throw new DomainError("DOCUMENT_NOT_FOUND", "Document is unavailable.", 404);
      const allowed =
        record.public ||
        (req.user &&
          (req.user.orgId === record.ownerOrgId ||
            ["regulator", "auditor"].includes(req.user.role)));
      if (!allowed) throw new DomainError("FORBIDDEN", "This document is restricted.", 403);
      if (record.storage === "ipfs" && !ipfs)
        throw new DomainError("IPFS_UNAVAILABLE", "Configure IPFS to retrieve this document.", 503);
      const encrypted =
        record.storage === "ipfs" && ipfs
          ? await ipfs.get(String(record.cid), String(record.ciphertextDigest))
          : row.bytes;
      const bytes = vault.open(encrypted);
      if (sha256(bytes) !== row.digest)
        throw new DomainError("DIGEST_MISMATCH", "Document integrity check failed.", 500);
      res.set({
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${row.name.replace(/[^a-zA-Z0-9._-]/g, "_")}"`,
        "X-Content-SHA256": row.digest,
      });
      res.send(bytes);
    }),
  );

  return router;
}
