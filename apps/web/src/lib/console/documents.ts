import { ApiError } from "@/lib/api/client";
import { documentUrl, uploadDocument } from "@/lib/api/endpoints";
import type { DocumentRecord } from "@/lib/api/types";

/** Browser-side digests, so a document's integrity is checked here rather than taken on trust. */

export async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Stores a file and confirms the digest the ledger anchored is the one computed on this device. */
export async function uploadVerified(file: File, isPublic: boolean): Promise<DocumentRecord> {
  const local = await sha256Hex(await file.arrayBuffer());
  const record = await uploadDocument(file, isPublic);
  if (record.digest !== local)
    throw new Error("The stored document does not match this file. Upload it again.");
  return record;
}

export interface VerifiedDownload {
  blob: Blob;
  name: string;
  digest: string;
  /** The digest computed here equals the recorded one. */
  verified: boolean;
}

function fileNameOf(response: Response, fallback: string) {
  const match = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "");
  return match?.[1] ?? fallback;
}

/** Fetches a document and compares the bytes received with the digest on record. */
export async function fetchVerified(id: string, expected?: string): Promise<VerifiedDownload> {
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
  const recorded = expected ?? response.headers.get("X-Content-SHA256");
  return {
    blob: new Blob([bytes], { type: "application/octet-stream" }),
    name: fileNameOf(response, "document"),
    digest,
    verified: digest === recorded,
  };
}

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
