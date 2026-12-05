/**
 * The last step before a recall is committed: a summary of exactly what will be recalled, because
 * a recall can't be edited or withdrawn once it is on the ledger.
 */
import type { ReactNode } from "react";
import { Button, Callout, Dialog, DialogContent } from "@/design";
import type { Lot, RecallClass } from "@/lib/api/types";
import { formatQuantity } from "@/lib/format";
import { recallClassNames } from "@/lib/roles";

/** One label and value line of the summary. */
function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5">
      <dt className="text-fg-muted">{label}</dt>
      <dd className="min-w-0 text-right font-medium text-fg tabular-nums">{children}</dd>
    </div>
  );
}

export function ConfirmRecallDialog({
  open,
  onOpenChange,
  lot,
  classification,
  attachment,
  pending,
  error,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lot: Lot;
  classification: RecallClass;
  attachment: string | undefined;
  pending: boolean;
  error: string | null;
  onConfirm: () => void;
}) {
  return (
    // While the recall is being committed the dialog can't be dismissed.
    <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <DialogContent
        title="Issue this recall?"
        description="It can’t be edited or withdrawn once it’s on the ledger."
        footer={
          <>
            <Button variant="ghost" disabled={pending} onClick={() => onOpenChange(false)}>
              Go back
            </Button>
            <Button variant="danger" loading={pending} onClick={onConfirm}>
              {pending ? "Waiting for the ledger" : "Issue recall"}
            </Button>
          </>
        }
      >
        <dl className="divide-y divide-border">
          <Line label="Medicine">{lot.name}</Line>
          <Line label="Lot">{lot.lotNumber}</Line>
          <Line label="Classification">{recallClassNames[classification]}</Line>
          <Line label="Dispense records covered">{formatQuantity(lot.dispenseRecords)}</Line>
          {attachment && <Line label="Attached notice">{attachment}</Line>}
        </dl>
        <p className="mt-3 text-fg-muted">
          Pharmacies can no longer dispense this lot. Patient apps match the notice on their own
          device, so nobody learns who was affected.
        </p>
        {error && (
          <Callout tone="danger" title="The recall was not issued" className="mt-3">
            {error}
          </Callout>
        )}
      </DialogContent>
    </Dialog>
  );
}
