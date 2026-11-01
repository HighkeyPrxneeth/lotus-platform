import { ArrowRight } from "lucide-react";
import { Callout, CustodyTrail, Hash, Section, Sheet, SheetContent, StatusPill } from "@/design";
import type { Shipment, Workspace } from "@/lib/api/types";
import { formatDate, formatQuantity } from "@/lib/format";
import { lotById, lotCustody, orgName } from "@/lib/console/supply";
import { DocumentAction } from "./DocumentAction";
import { LotCell, LotStatus } from "./LotCell";

export function ShipmentStatus({ shipment }: { shipment: Shipment }) {
  if (shipment.status === "accepted") return <StatusPill tone="success">Accepted</StatusPill>;
  if (shipment.status === "rejected") return <StatusPill tone="danger">Rejected</StatusPill>;
  return <StatusPill tone="warning">In transit</StatusPill>;
}

const row = "flex items-baseline justify-between gap-4 py-1.5";

export function ShipmentDetail({
  shipment,
  workspace,
  onClose,
}: {
  shipment: Shipment | null;
  workspace: Workspace;
  onClose: () => void;
}) {
  const lot = shipment ? lotById(workspace, shipment.lotId) : undefined;
  return (
    <Sheet open={Boolean(shipment)} onOpenChange={(open) => !open && onClose()}>
      {shipment && (
        <SheetContent
          title={shipment.kind === "return" ? "Return record" : "Shipment record"}
          description={lot ? `${lot.name} · lot ${lot.lotNumber}` : undefined}
        >
          <div className="grid gap-6 p-4">
            <div className="flex flex-wrap items-center gap-2 text-base font-medium text-fg">
              {orgName(workspace, shipment.fromOrgId)}
              <ArrowRight className="size-4 text-fg-subtle" aria-hidden />
              {orgName(workspace, shipment.toOrgId)}
            </div>
            {shipment.status === "rejected" && (
              <Callout tone="danger" title="Rejected by the recipient">
                {shipment.resolution || "No reason was recorded."} Units went back to the sender’s{" "}
                {shipment.sourceBucket === "quarantine" ? "quarantine" : "available stock"}.
              </Callout>
            )}
            <dl className="divide-y divide-border text-base">
              <div className={row}>
                <dt className="text-fg-muted">Status</dt>
                <dd>
                  <ShipmentStatus shipment={shipment} />
                </dd>
              </div>
              <div className={row}>
                <dt className="text-fg-muted">Units</dt>
                <dd className="font-medium text-fg tabular-nums">
                  {formatQuantity(shipment.quantity)}
                </dd>
              </div>
              <div className={row}>
                <dt className="text-fg-muted">Sent</dt>
                <dd className="text-fg">{formatDate(shipment.createdAt)}</dd>
              </div>
              {shipment.resolvedAt && (
                <div className={row}>
                  <dt className="text-fg-muted">Decided</dt>
                  <dd className="text-fg">{formatDate(shipment.resolvedAt)}</dd>
                </div>
              )}
              {shipment.kind === "return" && (
                <div className={row}>
                  <dt className="shrink-0 text-fg-muted">Return reason</dt>
                  <dd className="text-right text-fg">{shipment.reason || "Not recorded"}</dd>
                </div>
              )}
              <div className={row}>
                <dt className="text-fg-muted">Record id</dt>
                <dd className="shrink-0">
                  <Hash value={shipment.id} label="Shipment id" />
                </dd>
              </div>
            </dl>
            {lot && (
              <Section title="Lot">
                <div className="flex items-center justify-between gap-3">
                  <LotCell lot={lot} />
                  <LotStatus lot={lot} />
                </div>
                <CustodyTrail className="mt-4" steps={lotCustody(workspace, lot)} />
              </Section>
            )}
            {shipment.documentId && (
              <Section title="Manifest">
                <DocumentAction id={shipment.documentId} />
              </Section>
            )}
          </div>
        </SheetContent>
      )}
    </Sheet>
  );
}
