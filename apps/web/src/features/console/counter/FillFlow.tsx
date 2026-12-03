import { ListPlus, Pill, ScanLine, UserRoundCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Button, Callout, QrScanner, buttonClasses, haptic, toast } from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useCommand } from "@/lib/api/queries";
import type { Lot, SignedReceipt, Workspace } from "@/lib/api/types";
import { CodeError, parsePatientCode, type PatientCode } from "@/lib/console/counter-code";
import { formatQuantity } from "@/lib/format";
import { quantityError } from "@/lib/console/supply";
import { QuantityField } from "../supply/fields";
import { HandoverStrip, type Handover } from "./HandoverStrip";
import { PackStep } from "./PackStep";
import { ReceiptView } from "./ReceiptView";
import { reviewFill, type QueuedFill } from "./review";
import { ReviewChecks } from "./ReviewChecks";
import { StepRow, type StepState } from "./StepRow";

const MAX_BATCH = 50;

export interface FillFlowProps {
  workspace: Workspace;
  mode: "single" | "batch";
  queue: QueuedFill[];
  onQueue: (fill: QueuedFill) => Promise<void>;
}

export function FillFlow({ workspace, mode, queue, onQueue }: FillFlowProps) {
  const [code, setCode] = useState<PatientCode | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [lot, setLot] = useState<Lot | null>(null);
  const [quantity, setQuantity] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [receipt, setReceipt] = useState<SignedReceipt | null>(null);
  const [queueing, setQueueing] = useState(false);
  const [queueError, setQueueError] = useState<string | null>(null);
  const command = useCommand<{ receipt: SignedReceipt }>();

  const batch = mode === "batch";
  // Reading the live lot means a recall landing mid-fill blocks the fill immediately.
  const liveLot = lot ? (workspace.lots.find((item) => item.id === lot.id) ?? lot) : null;
  // Once committed the fill is history: its own code now reads as used, which is not a block.
  const review =
    code && liveLot && !receipt ? reviewFill(workspace, code, liveLot, batch ? queue : []) : null;
  const blocked = Boolean(review?.block);
  // A block (recalled or expired lot, spent permit) is felt as well as shown.
  useEffect(() => {
    if (blocked) haptic("error");
  }, [blocked]);
  const inputError = quantityError(quantity, review?.limit);

  const readCode = (text: string) => {
    try {
      setCode(parsePatientCode(text, workspace.network));
      setCodeError(null);
    } catch (error) {
      setCodeError(error instanceof CodeError ? error.message : "This code couldn’t be read.");
    }
  };

  const nextFill = () => {
    setCode(null);
    setCodeError(null);
    setLot(null);
    setQuantity("");
    setAttempted(false);
    setReceipt(null);
    setQueueError(null);
    command.reset();
  };

  const submit = async () => {
    setAttempted(true);
    if (!code || !liveLot || blocked || inputError) return;
    const fill = {
      lotId: liveLot.id,
      permitId: code.permitId,
      permitSecret: code.permitSecret,
      commitment: code.commitment,
      quantity: quantity.trim(),
    };
    if (!batch) {
      command.mutate(
        { name: "dispense", payload: fill },
        {
          onSuccess: (response) => {
            setReceipt(response.result.receipt);
            toast.success("Fill committed", { description: "Hand over the medicine." });
          },
        },
      );
      return;
    }
    setQueueing(true);
    setQueueError(null);
    try {
      await onQueue({ ...fill, key: crypto.randomUUID() });
      nextFill();
      toast.success("Added to the batch", { description: "Nothing is dispensed yet." });
    } catch (error) {
      setQueueError(errorMessage(error));
    } finally {
      setQueueing(false);
    }
  };

  const handover: Handover = receipt
    ? "released"
    : blocked
      ? "blocked"
      : command.isPending
        ? "committing"
        : "locked";
  const note = receipt
    ? `${formatQuantity(receipt.quantity)} units, receipt ready below`
    : review?.block
      ? review.block.title
      : command.isPending
        ? "Keep the medicine at the counter"
        : batch
          ? "Queued fills are drafts until the whole batch commits"
          : "The medicine stays here until the ledger commits";

  const stepOf = (ready: boolean, previousDone: boolean): StepState =>
    ready ? "done" : previousDone ? "active" : "upcoming";
  const finished = Boolean(receipt);
  const packState = stepOf(Boolean(lot), Boolean(code));
  const reviewState: StepState = finished
    ? "done"
    : !review
      ? "upcoming"
      : blocked
        ? "blocked"
        : "active";
  const dispenseState: StepState = finished ? "done" : !review || blocked ? "upcoming" : "active";

  return (
    <div className="grid grid-cols-1 gap-3">
      <HandoverStrip state={handover}>{note}</HandoverStrip>
      <ol className="divide-y divide-border rounded-lg border border-border bg-surface shadow-xs">
        <StepRow
          number={1}
          title="Patient code"
          state={code ? "done" : "active"}
          summary="One-time code received. It carries no patient identity."
          onChange={finished ? undefined : () => setCode(null)}
        >
          <div className="grid gap-3">
            <QrScanner
              onResult={readCode}
              scanLabel="Scan patient code"
              pasteLabel="Paste the patient code"
              pastePlaceholder="Paste the one-time code"
            />
            {codeError && <Callout tone="danger">{codeError}</Callout>}
          </div>
        </StepRow>
        <StepRow
          number={2}
          title="Shelf pack"
          state={packState}
          summary={liveLot ? `${liveLot.name} · lot ${liveLot.lotNumber}` : undefined}
          onChange={finished ? undefined : () => setLot(null)}
        >
          <PackStep workspace={workspace} onPack={setLot} />
        </StepRow>
        <StepRow
          number={3}
          title="Confirm"
          state={reviewState}
          summary="Product, lot, expiry, recall and balance checked"
        >
          {review && (
            <div className="grid gap-4">
              {review.block && (
                <Callout
                  tone="danger"
                  title={review.block.title}
                  action={
                    review.block.quarantine ? (
                      <Link to="/console/inventory" className={buttonClasses("secondary", "sm")}>
                        Open inventory
                      </Link>
                    ) : undefined
                  }
                >
                  {review.block.detail}
                </Callout>
              )}
              <ReviewChecks checks={review.checks} />
            </div>
          )}
        </StepRow>
        <StepRow
          number={4}
          title={batch ? "Quantity" : "Quantity and dispense"}
          state={dispenseState}
          summary={receipt ? `${formatQuantity(receipt.quantity)} units committed` : undefined}
        >
          <div className="grid gap-3 sm:max-w-sm">
            <QuantityField
              value={quantity}
              max={review?.limit}
              error={attempted ? inputError : undefined}
              onChange={setQuantity}
            />
            {command.error && <Callout tone="danger">{errorMessage(command.error)}</Callout>}
            {queueError && <Callout tone="danger">{queueError}</Callout>}
            {batch ? (
              <Button
                leadingIcon={<ListPlus aria-hidden />}
                loading={queueing}
                disabled={queue.length >= MAX_BATCH}
                onClick={submit}
              >
                {queue.length >= MAX_BATCH ? "Batch is full" : "Add to batch"}
              </Button>
            ) : (
              <Button
                size="lg"
                leadingIcon={<Pill aria-hidden />}
                loading={command.isPending}
                onClick={submit}
              >
                {command.isPending ? "Committing to the ledger…" : "Dispense"}
              </Button>
            )}
          </div>
        </StepRow>
        {!batch && (
          <StepRow number={5} title="Receipt" state={finished ? "active" : "upcoming"}>
            {receipt && (
              <div className="grid gap-4">
                <ReceiptView receipt={receipt} lot={liveLot ?? undefined} />
                <div className="flex justify-end border-t border-border pt-3">
                  <Button leadingIcon={<UserRoundCheck aria-hidden />} onClick={nextFill}>
                    Next patient
                  </Button>
                </div>
              </div>
            )}
          </StepRow>
        )}
      </ol>
      {!code && !lot && !finished && (
        <p className="flex items-center gap-1.5 text-sm text-fg-subtle">
          <ScanLine className="size-3.5" aria-hidden />
          Handheld scanners work too: they type into the focused field.
        </p>
      )}
    </div>
  );
}
