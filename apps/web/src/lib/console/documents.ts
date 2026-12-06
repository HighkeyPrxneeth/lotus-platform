// Uploading and downloading documents with a check on this device: the browser computes each
// file's SHA-256 digest (a fingerprint that changes if a single byte changes) itself, so a
// document's integrity is checked here rather than taken on trust.
import { ApiError } from "@/lib/api/client";
import { documentUrl, uploadDocument } from "@/lib/api/endpoints";
import type { DocumentRecord } from "@/lib/api/types";
import { sha256Hex } from "@/lib/encoding";

/** Stores a file and confirms the digest the ledger anchored is the one computed on this device. */
export async function uploadVerified(file: File, isPublic: boolean): Promise<DocumentRecord> {
  const local = await sha256Hex(await file.arrayBuffer());
  const record = await uploadDocument(file, isPublic);
  if (record.digest !== local)
    throw new Error("The stored document does not match this file. Upload it again.");
  return record;
}

interface VerifiedDownload {
  blob: Blob;
  name: string;
  digest: string;
  /** The digest computed here equals the recorded one. */
  verified: boolean;
}

/** The file name the server suggests in its Content-Disposition header, or the fallback. */
function fileNameOf(response: Response, fallback: string) {
  const match = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "");
  return match?.[1] ?? fallback;
}

/** Fetches a document and compares the bytes received with the digest on record. */
export async function fetchVerified(id: string, expected?: string): Promise<VerifiedDownload> {
  // fetch rejects only when no response arrived at all (offline, server down).
  const response = await fetch(documentUrl(id), { credentials: "same-origin" }).catch(() => {
    throw new ApiError("NETWORK_ERROR", 0);
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: { code?: string; message?: string };
    } | null;
    throw new ApiError(
      body?.error?.code ?? "REQUEST_FAILED",
      response.status,
      body?.error?.message ?? "This document couldn’t be opened.",
    );
  }
  const bytes = await response.arrayBuffer();
  const digest = await sha256Hex(bytes);
  // Without a digest from the caller, compare with the one the server says it recorded.
  const recorded = expected ?? response.headers.get("X-Content-SHA256");
  return {
    blob: new Blob([bytes], { type: "application/octet-stream" }),
    name: fileNameOf(response, "document"),
    digest,
    verified: digest === recorded,
  };
}
