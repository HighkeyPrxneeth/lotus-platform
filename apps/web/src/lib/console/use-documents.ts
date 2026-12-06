// Hooks for documents staff attach to ledger actions: the uploader's own list of documents, and
// uploading a file once even when the action is retried.
import { useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { DocumentRecord } from "@/lib/api/types";
import { useDraftList } from "./draft-list";
import { useSession, queryKeys } from "@/lib/api/queries";
import { uploadVerified } from "./documents";

export interface IndexedDocument extends DocumentRecord {
  /** Milliseconds. */
  uploadedAt: number;
}

/**
 * The ledger has no document listing, so the digest, CID (the IPFS content address, when the file
 * is also stored on IPFS) and name returned at upload time are kept
 * in the uploader's sealed draft store. Documents referenced by a lot or shipment appear without
 * this index too; it adds the metadata only the upload response carries.
 */
export function useDocumentIndex() {
  const { data: session } = useSession();
  const id = session?.user ? `documents_${session.user.id}` : undefined;
  return useDraftList<IndexedDocument>(id);
}

/**
 * Attaches a file to a command. A failed command can be retried without storing the same file
 * twice, because the stored record is reused while the file is unchanged.
 */
export function useAttachment(isPublic: boolean) {
  const client = useQueryClient();
  const index = useDocumentIndex();
  const stored = useRef<{ key: string; record: DocumentRecord } | null>(null);

  return async (file: File | null): Promise<DocumentRecord | null> => {
    if (!file) return null;
    // Name, size and modified time identify "the same file" well enough without reading it again.
    const key = `${file.name}:${file.size}:${file.lastModified}:${isPublic}`;
    if (stored.current?.key === key) return stored.current.record;
    const record = await uploadVerified(file, isPublic);
    stored.current = { key, record };
    // The document itself is committed; a failed index write only loses its listing metadata.
    await index.append({ ...record, uploadedAt: Date.now() }).catch(() => undefined);
    client.invalidateQueries({ queryKey: queryKeys.workspace });
    return record;
  };
}
