/**
 * A recall's "Provenance" card: what the decision was based on (an official notice, a safety
 * signal or the authority's own decision), who issued it and when, and its ids.
 */
import { Download } from "lucide-react";
import type { ReactNode } from "react";
import { Badge, Card, CardBody, CardHeader, Hash, Skeleton } from "@/design";
import { documentUrl } from "@/lib/api/endpoints";
import type { Lot, Recall } from "@/lib/api/types";
import { formatDateTimeMs } from "@/lib/format";
import type { Provenance } from "@/lib/console/recall-records";
import { provenanceTones } from "./RecallList";

/** One label and value row of the details list. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2 first:pt-0 last:pb-0">
      <dt className="shrink-0 text-sm text-fg-muted">{label}</dt>
      <dd className="min-w-0 text-right text-sm text-fg">{children}</dd>
    </div>
  );
}

export function ProvenanceCard({
  recall,
  lot,
  provenance,
  issuer,
}: {
  recall: Recall;
  lot: Lot;
  provenance: Provenance | undefined;
  issuer: string | undefined;
}) {
  return (
    <Card>
      <CardHeader title="Provenance" description="How this decision reached the ledger." />
      <CardBody>
        {/* A placeholder for when no provenance was worked out for this recall. */}
        {provenance ? (
          <div className="mb-4">
            <Badge tone={provenanceTones[provenance.kind]}>{provenance.label}</Badge>
            <p className="mt-2 text-fg-muted">{provenance.detail}</p>
          </div>
        ) : (
          <Skeleton className="mb-4 h-14" />
        )}
        <dl className="divide-y divide-border border-t border-border pt-2">
          <Row label="Issued by">{issuer ?? "Safety authority"}</Row>
          <Row label="Committed">{formatDateTimeMs(recall.issuedAt * 1000)}</Row>
          <Row label="Recall id">
            <Hash value={recall.id} label="Recall id" />
          </Row>
          <Row label="Lot id">
            <Hash value={lot.id} label="Lot id" />
          </Row>
          {recall.documentId && (
            <Row label="Notice">
              <a
                href={documentUrl(recall.documentId)}
                className="inline-flex items-center gap-1 text-accent-text hover:underline"
              >
                <Download className="size-3.5" aria-hidden />
                Download
              </a>
            </Row>
          )}
        </dl>
      </CardBody>
    </Card>
  );
}
