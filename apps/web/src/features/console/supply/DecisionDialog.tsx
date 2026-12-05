/**
 * The dialog for accepting or rejecting a shipment or return addressed to this organization. It
 * shows exactly how stock will change before anything is committed, and a rejection needs a
 * reason the sender can act on.
 */
import { ArrowRight, Check, X } from "lucide-react";
import { useState } from "react";
import {
  Button,
  Callout,
  Dialog,
  DialogClose,
  DialogContent,
  Field,
  Textarea,
  cn,
  toast,
} from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useCommand } from "@/lib/api/queries";
import type { Shipment, Workspace } from "@/lib/api/types";
import { formatQuantity } from "@/lib/format";
import { decisionImpact, lotById, orgName, type StockChange } from "@/lib/console/supply";
import { LotCell } from "./LotCell";

/** A shipment and what the user chose to do with it. */
export interface Decision {
  shipment: Shipment;
  action: "accept" | "reject";
}

/** One stock bucket before and after the decision; buckets that change are emphasized. */
function ChangeRow({ change }: { change: StockChange }) {
  const changed = change.after !== change.before;
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <span className={cn("text-base", changed ? "text-fg" : "text-fg-muted")}>{change.label}</span>
      <span className="flex items-center gap-1.5 tabular-nums">
        <span className="text-fg-muted">{formatQuantity(change.before)}</span>
        <ArrowRight className="size-3.5 text-fg-subtle" aria-hidden />
        <span className={cn(changed ? "font-semibold text-fg" : "text-fg-muted")}>
          {formatQuantity(change.after)}
        </span>
      </span>
    </div>
  );
}

/** Why accepted units go to quarantine instead of available stock. */
const diversionNotes = {
  return: "Returned stock always arrives in quarantine and can’t be dispensed or forwarded.",
  recalled: "This lot is recalled, so accepted units go straight to quarantine.",
  expired: "This lot has expired, so accepted units go straight to quarantine.",
};

function submitLabel(committing: boolean, rejecting: boolean) {
  if (committing) return "Committing…";
  return rejecting ? "Reject shipment" : "Accept shipment";
}

function DecisionBody({
  decision,
  workspace,
  onClose,
}: {
  decision: Decision;
  workspace: Workspace;
  onClose: () => void;
}) {
  const { shipment, action } = decision;
  const rejecting = action === "reject";
  const lot = lotById(workspace, shipment.lotId);
  const impact = decisionImpact(workspace, shipment, action);
  const command = useCommand();
  const [reason, setReason] = useState("");
  // The reason's error appears only after the first attempt to commit.
  const [attempted, setAttempted] = useState(false);
  const reasonError =
    rejecting && reason.trim().length < 3 ? "Say why, so the sender can act on it." : undefined;

  const commit = () => {
    setAttempted(true);
    if (reasonError) return;
    command.mutate(
      {
        name: "receive",
        payload: {
          shipmentId: shipment.id,
          action,
          ...(rejecting ? { reason: reason.trim() } : {}),
        },
      },
      {
        onSuccess: () => {
          toast.success(rejecting ? "Shipment rejected" : "Custody accepted", {
            description: rejecting
              ? "The units went back to the sender."
              : "Your stock is updated on the ledger.",
          });
          onClose();
        },
      },
    );
  };

  return (
    <DialogContent
      title={rejecting ? "Reject this shipment?" : "Accept custody?"}
      description={`${formatQuantity(shipment.quantity)} units from ${orgName(workspace, shipment.fromOrgId)}`}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="ghost">Cancel</Button>
          </DialogClose>
          <Button
            variant={rejecting ? "danger" : "primary"}
            loading={command.isPending}
            leadingIcon={rejecting ? <X aria-hidden /> : <Check aria-hidden />}
            onClick={commit}
          >
            {submitLabel(command.isPending, rejecting)}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <LotCell lot={lot} />
        {shipment.kind === "return" && shipment.reason && (
          <p className="text-base text-fg-muted">Return reason: {shipment.reason}</p>
        )}
        <div className="rounded-md border border-border px-3 py-1.5">
          <div className="divide-y divide-border">
            {impact.changes.map((change) => (
              <ChangeRow key={change.label} change={change} />
            ))}
          </div>
        </div>
        <p className="text-base text-fg-muted">{impact.sender}</p>
        {/* A rejection sends the units back, so where accepted units would go doesn't apply. */}
        {impact.diverted && !rejecting && (
          <Callout tone="warning">{diversionNotes[impact.diverted]}</Callout>
        )}
        {rejecting && (
          <Field label="Reason for rejection" required error={attempted ? reasonError : undefined}>
            <Textarea
              rows={3}
              autoFocus
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Damaged cartons, temperature excursion, wrong quantity…"
            />
          </Field>
        )}
        {command.error && <Callout tone="danger">{errorMessage(command.error)}</Callout>}
      </div>
    </DialogContent>
  );
}

/** Confirms an accept or reject, showing the effect on stock before anything is committed. */
export function DecisionDialog({
  decision,
  workspace,
  onClose,
}: {
  decision: Decision | null;
  workspace: Workspace | undefined;
  onClose: () => void;
}) {
  return (
    <Dialog open={Boolean(decision)} onOpenChange={(open) => !open && onClose()}>
      {/* Keyed by shipment and action, so each decision starts with an empty reason. */}
      {decision && workspace && (
        <DecisionBody
          key={`${decision.shipment.id}-${decision.action}`}
          decision={decision}
          workspace={workspace}
          onClose={onClose}
        />
      )}
    </Dialog>
  );
}
