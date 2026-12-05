/**
 * The side sheet for one anonymous side-effect report (safety authority). The patient's text was
 * encrypted so only the safety authority can read it; opening the sheet asks the server to
 * decrypt it, and the server checks it against the digest recorded on the ledger.
 */
import { LockOpen } from "lucide-react";
import { Callout, Hash, Sheet, SheetContent, Skeleton } from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useReport } from "@/lib/api/queries";
import type { Lot, Report } from "@/lib/api/types";
import { formatDateTimeMs } from "@/lib/format";
import { SeverityMeter } from "../shared/SeverityMeter";

/** The decrypted text, loaded only when the sheet opens. */
function Narrative({ reportId }: { reportId: string }) {
  const narrative = useReport(reportId);
  if (narrative.isPending)
    return (
      <div className="grid gap-2" aria-busy="true" aria-label="Decrypting report">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-4 w-3/5" />
      </div>
    );
  if (narrative.isError)
    return (
      <Callout tone="danger" title="This report couldn’t be opened">
        {errorMessage(narrative.error)}
      </Callout>
    );
  return (
    <>
      <blockquote className="rounded-md border border-border bg-surface-2 p-3 break-words whitespace-pre-wrap text-fg">
        {narrative.data.text}
      </blockquote>
      <p className="mt-2 flex items-start gap-1.5 text-sm text-fg-muted">
        <LockOpen className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        Decrypted for authorized safety staff. Its digest matches the one on the ledger.
      </p>
    </>
  );
}

export function ReportSheet({
  report,
  lot,
  onClose,
}: {
  report: Report | null;
  lot: Lot | undefined;
  onClose: () => void;
}) {
  return (
    <Sheet open={Boolean(report)} onOpenChange={(open) => !open && onClose()}>
      {report && (
        <SheetContent
          title="Protected narrative"
          description={lot ? `${lot.name} · lot ${lot.lotNumber}` : undefined}
        >
          <div className="grid gap-5 p-4">
            <dl className="grid gap-2 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-fg-muted">Severity</dt>
                <dd>
                  <SeverityMeter severity={report.severity} />
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-fg-muted">Received</dt>
                <dd className="text-fg">{formatDateTimeMs(report.at * 1000)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-fg-muted">Report digest</dt>
                <dd className="min-w-0">
                  <Hash value={report.digest} label="Report digest" />
                </dd>
              </div>
            </dl>
            <div>
              <h3 className="mb-2 text-sm font-medium text-fg">What the patient wrote</h3>
              <Narrative reportId={report.id} />
            </div>
            <Callout tone="neutral">
              The proof shows the sender received this lot. It doesn’t identify them or establish
              that the lot caused this event.
            </Callout>
          </div>
        </SheetContent>
      )}
    </Sheet>
  );
}
