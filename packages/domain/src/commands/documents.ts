import { fail } from "../errors.ts";
import type { LedgerDocument } from "../model.ts";
import { HEX_DIGEST, matches, optionalString, requireRole, text } from "../validation.ts";
import type { CommandContext, CommandResult } from "./context.ts";

/** IPFS CIDv1 in base32, as Kubo prints it. */
const CID_V1_BASE32 = /^b[a-z2-7]{20,120}$/;

/**
 * Anchors a document's digest on the ledger. The bytes stay off-ledger: in the API's database, or
 * encrypted on IPFS, in which case the CID and the ciphertext digest are anchored too.
 */
export async function registerDocument({
  tx,
  actor,
  payload: p,
}: CommandContext): Promise<CommandResult> {
  requireRole(actor, "manufacturer", "distributor", "pharmacy", "regulator");
  fail(matches(p.digest, HEX_DIGEST), "INVALID_DIGEST", "Invalid document digest.");
  const document: LedgerDocument = {
    id: text(p.id, "Document ID"),
    name: text(p.name, "Document name"),
    digest: p.digest,
    ownerOrgId: actor.orgId,
    public: p.public === true,
    mime: optionalString(p.mime, "MIME type") ?? "application/octet-stream",
  };
  if (p.storage === "ipfs") {
    fail(
      matches(p.cid, CID_V1_BASE32) && matches(p.ciphertextDigest, HEX_DIGEST),
      "INVALID_DOCUMENT_STORAGE",
      "IPFS CID and encrypted content digest are required.",
    );
    document.storage = "ipfs";
    document.cid = p.cid;
    document.ciphertextDigest = p.ciphertextDigest;
  }
  tx.put(`document:${document.id}`, document);
  return { document };
}
