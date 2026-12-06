// Uploading and downloading supporting documents (for example a certificate of analysis for
// a lot). The file is stored encrypted; the ledger records its name, its SHA-256 digest and
// who may read it.
import { randomUUID } from "node:crypto";
import { Router } from "express";
import { DomainError } from "@lotus/domain";
import type { AppContext } from "../context.ts";
import type { LedgerDocument } from "../types.ts";
import { actorOf, authenticated, type StaffUser } from "../http/auth.ts";
import { asyncRoute } from "../http/errors.ts";
import { sha256 } from "../http/validation.ts";

const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
/**
 * Base64 text is a third longer than the bytes it holds, so 5 MB arrives as about 7 million
 * characters.
 */
const MAX_BASE64_LENGTH = 7_500_000;

interface DocumentRow {
  id: string;
  ownerOrgId: string | null;
  name: string;
  digest: string;
  bytes: Uint8Array;
  anonymous: number;
}

/**
 * A public document is open to everyone. Any other is open only to staff of the organization
 * that owns it, and to regulators and auditors.
 */
function mayRead(record: LedgerDocument, user: StaffUser | null | undefined): boolean {
  if (record.public) return true;
  if (!user) return false;
  return user.orgId === record.ownerOrgId || ["regulator", "auditor"].includes(user.role);
}

/**
 * Supporting documents. Bytes are sealed (encrypted) with the storage key before they leave
 * this process. With IPFS (a content-addressed file store) configured, only the encrypted
 * bytes are stored there, and their CID (the address IPFS derives from the content) and
 * digest are recorded on the ledger alongside the digest of the original file.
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
      // The ledger record comes first; the local copy is written only once it has committed.
      const result = await ledger.run(
        user,
        "registerDocument",
        { id, name: fileName, mime: mimeType, digest, public: isPublic === true, ...location },
        randomUUID(),
      );
      // Columns: id, ownerOrgId, name, mime, digest, bytes (sealed), anonymous, createdAt.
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
      // Anonymous report uploads share this table but are never served here.
      if (!row || row.anonymous || !record)
        throw new DomainError("DOCUMENT_NOT_FOUND", "Document is unavailable.", 404);
      // The ledger record must still describe the file stored here. A record that was registered
      // again over the original (another owner, or another digest) is not trusted for access.
      if (record.ownerOrgId !== row.ownerOrgId || record.digest !== row.digest)
        throw new DomainError(
          "DOCUMENT_MISMATCH",
          "This document's ledger record does not match the stored file.",
          409,
        );
      if (!mayRead(record, req.user))
        throw new DomainError("FORBIDDEN", "This document is restricted.", 403);
      // Always a download, never shown inline, and the file name is reduced to safe characters.
      const headers = {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${row.name.replace(/[^a-zA-Z0-9._-]/g, "_")}"`,
        // The ledger's digest, not the API's own copy: it is the one nobody can quietly change.
        "X-Content-SHA256": record.digest,
      };
      // HEAD asks for the headers only (the web app reads the recorded digest this way), so it is
      // answered from the record without fetching or decrypting the file.
      if (req.method === "HEAD") return void res.set(headers).end();
      if (record.storage === "ipfs" && !ipfs)
        throw new DomainError("IPFS_UNAVAILABLE", "Configure IPFS to retrieve this document.", 503);
      const encrypted =
        record.storage === "ipfs" && ipfs
          ? await ipfs.get(String(record.cid), String(record.ciphertextDigest))
          : row.bytes;
      const bytes = vault.open(encrypted);
      // Refuse to serve a file that no longer matches the digest the ledger recorded at upload.
      if (sha256(bytes) !== record.digest)
        throw new DomainError("DIGEST_MISMATCH", "Document integrity check failed.", 500);
      res.set(headers);
      res.send(bytes);
    }),
  );

  return router;
}
