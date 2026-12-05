/**
 * The side sheet for one of the manufacturer's lots: its key facts, custody trail (which
 * organizations have held it), this organization's stock, the certificate of analysis and the
 * printable pack QR code.
 */
import { Download } from "lucide-react";
import { Callout, CustodyTrail, EmptyState, Hash, Section, Sheet, SheetContent } from "@/design";
import type { Lot, Workspace } from "@/lib/api/types";
import { formatDate, formatQuantity } from "@/lib/format";
import { lotCustody, stockOf } from "@/lib/console/supply";
import { useDocumentIndex } from "@/lib/console/use-documents";
import { DocumentAction } from "../supply/DocumentAction";
import { LotStatus } from "../supply/LotCell";
import { BucketList, StockBar } from "../supply/StockBar";
import { PackLabel } from "./PackLabel";

/** Classes for one label and value row of the facts list. */
const factRow = "flex items-baseline justify-between gap-4 py-1.5";

/**
 * The lot's certificate of analysis. The name and digest come from this user's own document index,
 * so a certificate someone else uploaded shows a generic name and no digest.
 */
function Certificate({ documentId }: { documentId: string }) {
  const documentIndex = useDocumentIndex();
  const record = documentIndex.items.find((item) => item.id === documentId);
  return (
    <div className="grid gap-2 rounded-md border border-border p-3">
      <div className="min-w-0">
        <div className="truncate text-base font-medium text-fg">
          {record?.name ?? "Certificate of analysis"}
        </div>
        {record && (
          <div className="flex items-center gap-1.5 text-sm text-fg-subtle">
            SHA-256 <Hash value={record.digest} label="SHA-256 digest" head={10} tail={8} />
          </div>
        )}
      </div>
      <DocumentAction id={documentId} digest={record?.digest} />
    </div>
  );
}

export function LotDetail({
  lot,
  workspace,
  onClose,
}: {
  lot: Lot | null;
  workspace: Workspace;
  onClose: () => void;
}) {
  const stock = lot ? stockOf(workspace, lot.id) : undefined;
  return (
    <Sheet open={Boolean(lot)} onOpenChange={(open) => !open && onClose()}>
      {lot && (
        <SheetContent
          title={lot.name}
          description={`${lot.namespace} ${lot.code} · lot ${lot.lotNumber}`}
        >
          <div className="grid gap-6 p-4">
            {lot.recallId && (
              <Callout tone="danger" title="This lot is recalled">
                Dispensing is blocked everywhere. Remaining stock can move only as a return.
              </Callout>
            )}
            <LotFacts lot={lot} />
            <Section title="Custody">
              <CustodyTrail steps={lotCustody(workspace, lot)} />
            </Section>
            {stock && (
              <Section title="Your stock">
                <StockBar stock={stock} className="mb-3" />
                <BucketList stock={stock} />
              </Section>
            )}
            <Section title="Documents">
              {lot.documentId ? (
                <Certificate documentId={lot.documentId} />
              ) : (
                <EmptyState
                  bordered
                  className="py-6"
                  icon={<Download aria-hidden />}
                  title="No certificate attached"
                  description="A certificate can only be attached when the lot is registered."
                />
              )}
            </Section>
            <Section title="Pack QR">
              <PackLabel lot={lot} />
            </Section>
          </div>
        </SheetContent>
      )}
    </Sheet>
  );
}

/** Status, expiry, issued units, registration date and id. */
function LotFacts({ lot }: { lot: Lot }) {
  return (
    <dl className="divide-y divide-border text-base">
      <div className={factRow}>
        <dt className="text-fg-muted">Status</dt>
        <dd>
          <LotStatus lot={lot} />
        </dd>
      </div>
      <div className={factRow}>
        <dt className="text-fg-muted">Expiry</dt>
        <dd className="text-fg">{formatDate(lot.expiry)}</dd>
      </div>
      <div className={factRow}>
        <dt className="text-fg-muted">Issued</dt>
        <dd className="text-fg tabular-nums">{formatQuantity(lot.quantity)} units</dd>
      </div>
      <div className={factRow}>
        <dt className="text-fg-muted">Registered</dt>
        <dd className="text-fg">{formatDate(lot.registeredAt)}</dd>
      </div>
      <div className={factRow}>
        <dt className="text-fg-muted">Lot id</dt>
        <dd className="shrink-0">
          <Hash value={lot.id} label="Lot id" />
        </dd>
      </div>
    </dl>
  );
}
