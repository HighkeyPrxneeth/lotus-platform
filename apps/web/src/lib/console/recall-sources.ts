// Works out where each recall came from (its provenance: a patient safety signal, an imported
// official notice or a manual action) by checking attached documents against imported notices.
import { useQueries } from "@tanstack/react-query";
import { useMemo } from "react";
import { isApiError } from "@/lib/api/client";
import { getDocumentDigest } from "@/lib/api/endpoints";
import { useImports } from "@/lib/api/queries";
import type { Recall } from "@/lib/api/types";
import { recallProvenance, type Provenance } from "./recall-records";

/** Provenance per recall id, verified against the imported notices held by the API. */
export function useRecallProvenance(recalls: readonly Recall[]): Map<string, Provenance> {
  const imports = useImports();
  const withDocument = recalls.filter((recall) => recall.documentId);
  // One request per attached document for its digest (a SHA-256 fingerprint of the file). A digest
  // never changes, so it is never fetched again, and a refusal from the API is not retried.
  const digests = useQueries({
    queries: withDocument.map((recall) => ({
      queryKey: ["document-digest", recall.documentId],
      queryFn: () => getDocumentDigest(recall.documentId!),
      staleTime: Infinity,
      retry: (failures: number, error: unknown) => failures < 2 && !isApiError(error),
    })),
  });
  const digestKey = digests.map((digest) => digest.data ?? "").join();
  return useMemo(() => {
    const byDocument = new Map(
      withDocument.map((recall, index) => [recall.documentId, digests[index]?.data ?? undefined]),
    );
    return new Map(
      recalls.map((recall) => [
        recall.id,
        recallProvenance(recall, byDocument.get(recall.documentId), imports.data ?? []),
      ]),
    );
    // `digests` is a new array each render; `digestKey` captures its content.
  }, [recalls, imports.data, digestKey]);
}
