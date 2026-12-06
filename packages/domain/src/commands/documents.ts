// The registerDocument command: puts a document's fingerprint on the ledger.
import { fail } from "../errors.ts";
import type { LedgerDocument } from "../model.ts";
import { HEX_DIGEST, matches, optionalString, requireRole, text } from "../validation.ts";
import type { CommandContext, CommandResult } from "./context.ts";

/**
 * An IPFS CID (content identifier: the address IPFS derives from a file's hash), in the version 1
 * base32 form Kubo, the usual IPFS server, prints.
 */
const CID_V1_BASE32 = /^b[a-z2-7]{20,120}$/;

/**
 * Anchors a document's digest on the ledger. The bytes stay off-ledger: in the API's database, or
 * encrypted on IPFS, in which case the CID and the ciphertext digest are anchored too.
 */
export async function registerDocument({
  state,
  actor,
  payload,
}: CommandContext): Promise<CommandResult> {
  requireRole(actor, "manufacturer", "distributor", "pharmacy", "regulator");
  fail(matches(payload.digest, HEX_DIGEST), "INVALID_DIGEST", "Invalid document digest.");
  const document: LedgerDocument = {
    id: text(payload.id, "Document ID"),
    name: text(payload.name, "Document name"),
    digest: payload.digest,
    ownerOrgId: actor.orgId,
    public: payload.public === true,
    mime: optionalString(payload.mime, "MIME type") ?? "application/octet-stream",
  };
  if (payload.storage === "ipfs") {
    fail(
      matches(payload.cid, CID_V1_BASE32) && matches(payload.ciphertextDigest, HEX_DIGEST),
      "INVALID_DOCUMENT_STORAGE",
      "IPFS CID and encrypted content digest are required.",
    );
    document.storage = "ipfs";
    document.cid = payload.cid;
    document.ciphertextDigest = payload.ciphertextDigest;
  }
  // A document is registered once. Without this, anyone allowed to register documents could
  // overwrite another organization's record (its digest, owner or public flag), since document ids
  // appear in the public feed.
  fail(
    !(await state.get(`document:${document.id}`)),
    "DOCUMENT_EXISTS",
    "A document with this ID is already registered.",
    409,
  );
  state.put(`document:${document.id}`, document);
  return { document };
}
