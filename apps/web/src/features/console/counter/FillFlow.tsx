// The pharmacy's step-by-step fill at the dispensing counter: read the patient's one-time code,
// scan the shelf pack, review the safety checks, then enter a quantity and dispense (or add the
// fill to the batch queue). The strip on top says whether the medicine may leave the counter yet.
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

/** Most fills one batch may hold. */
const MAX_BATCH = 50;

type FillReview = ReturnType<typeof reviewFill>;

/** What the dispense command sends: a queued fill without its local queue key. */
type FillPayload = Omit<QueuedFill, "key">;

interface FillFlowProps {
  workspace: Workspace;
  mode: "single" | "batch";
  queue: QueuedFill[];
  onQueue: (fill: QueuedFill) => Promise<void>;
}

/** Where the fill stands, which decides the handover strip and every step's state. */
interface FillProgress {
  receipt: SignedReceipt | null;
  review: FillReview | null;
  committing: boolean;
  batch: boolean;
}

/** The strip's state, most decisive first: a commit releases, a failed check blocks. */
function handoverState({ receipt, review, committing }: FillProgress): Handover {
  if (receipt) return "released";
  if (review?.block) return "blocked";
  if (committing) return "committing";
  return "locked";
}

/** The short line beside the strip's title, in the same order of priority. */
function describeHandover({ receipt, review, committing, batch }: FillProgress): string {
  if (receipt) return `${formatQuantity(receipt.quantity)} units, receipt ready below`;
  if (review?.block) return review.block.title;
  if (committing) return "Keep the medicine at the counter";
  if (batch) return "Queued fills are drafts until the whole batch commits";
  return "The medicine stays here until the ledger commits";
}

/**
 * Step 3 (Confirm) opens once the patient code and the pack are both in, and turns red when a
 * check blocks the fill.
 */
function confirmStepState(finished: boolean, review: FillReview | null): StepState {
  if (finished) return "done";
  if (!review) return "upcoming";
  if (review.block) return "blocked";
  return "active";
}

/** Step 4 (Quantity) opens only after a review that found nothing blocking. */
function quantityStepState(finished: boolean, review: FillReview | null): StepState {
  if (finished) return "done";
  if (!review || review.block) return "upcoming";
  return "active";
}

/** Step 2 (Shelf pack) is done once a lot is chosen, and open as soon as the patient code is in. */
function packStepState(hasLot: boolean, hasCode: boolean): StepState {
  if (hasLot) return "done";
  if (hasCode) return "active";
  return "upcoming";
}

export function FillFlow({ workspace, mode, queue, onQueue }: FillFlowProps) {
  const [code, setCode] = useState<PatientCode | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [lot, setLot] = useState<Lot | null>(null);
  const [quantity, setQuantity] = useState("");
  // Quantity errors stay hidden until the pharmacist first tries to submit.
  const [attempted, setAttempted] = useState(false);
  const [receipt, setReceipt] = useState<SignedReceipt | null>(null);
  const [queueing, setQueueing] = useState(false);
  const [queueError, setQueueError] = useState<string | null>(null);
  const command = useCommand<{ receipt: SignedReceipt }>();

  const batch = mode === "batch";
  // Reading the live lot means a recall landing mid-fill blocks the fill immediately.
  const liveLot = lot ? (workspace.lots.find((item) => item.id === lot.id) ?? lot) : null;
  // Once committed the fill is history: its own code now reads as used, which is not a block.
  // In batch mode the queued fills count too, so the queue can't overdraw stock or a prescription.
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

  /** Clears everything for the next patient. */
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

  const dispenseNow = (fill: FillPayload) => {
    command.mutate(
      { name: "dispense", payload: fill },
      {
        onSuccess: (response) => {
          setReceipt(response.result.receipt);
          toast.success("Fill committed", { description: "Hand over the medicine." });
        },
      },
    );
  };

  /** Batch mode only saves the fill to the queue; nothing is dispensed until the batch commits. */
  const addToBatch = async (fill: FillPayload) => {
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

  const submit = async () => {
    setAttempted(true);
    if (!code || !liveLot || blocked || inputError) return;
    const fill: FillPayload = {
      lotId: liveLot.id,
      permitId: code.permitId,
      permitSecret: code.permitSecret,
      commitment: code.commitment,
      quantity: quantity.trim(),
    };
    if (!batch) {
      dispenseNow(fill);
      return;
    }
    await addToBatch(fill);
  };

  const finished = Boolean(receipt);
  const progress: FillProgress = { receipt, review, committing: command.isPending, batch };

  return (
    <div className="grid grid-cols-1 gap-3">
      <HandoverStrip state={handoverState(progress)}>{describeHandover(progress)}</HandoverStrip>
      <ol className="divide-y divide-border rounded-lg border border-border bg-surface shadow-xs">
        <StepRow
          number={1}
          title="Patient code"
          state={code ? "done" : "active"}
          summary="One-time code received. It carries no patient identity."
          onChange={finished ? undefined : () => setCode(null)}
        >
          <PatientCodeInput error={codeError} onRead={readCode} />
        </StepRow>
        <StepRow
          number={2}
          title="Shelf pack"
          state={packStepState(Boolean(lot), Boolean(code))}
          summary={liveLot ? `${liveLot.name} · lot ${liveLot.lotNumber}` : undefined}
          onChange={finished ? undefined : () => setLot(null)}
        >
          <PackStep workspace={workspace} onPack={setLot} />
        </StepRow>
        <StepRow
          number={3}
          title="Confirm"
          state={confirmStepState(finished, review)}
          summary="Product, lot, expiry, recall and balance checked"
        >
          {review && <ReviewBody review={review} />}
        </StepRow>
        <StepRow
          number={4}
          title={batch ? "Quantity" : "Quantity and dispense"}
          state={quantityStepState(finished, review)}
          summary={receipt ? `${formatQuantity(receipt.quantity)} units committed` : undefined}
        >
          <QuantityBody
            quantity={quantity}
            limit={review?.limit}
            error={attempted ? inputError : undefined}
            onQuantity={setQuantity}
            commandError={command.error}
            queueError={queueError}
            batch={batch}
            batchFull={queue.length >= MAX_BATCH}
            queueing={queueing}
            committing={command.isPending}
            onSubmit={submit}
          />
        </StepRow>
        {!batch && (
          <StepRow number={5} title="Receipt" state={finished ? "active" : "upcoming"}>
            {receipt && <ReceiptBody receipt={receipt} lot={liveLot} onNext={nextFill} />}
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

/** Step 1: the patient shows a QR code from their app, or it is pasted in. */
function PatientCodeInput({
  error,
  onRead,
}: {
  error: string | null;
  onRead: (text: string) => void;
}) {
  return (
    <div className="grid gap-3">
      <QrScanner
        onResult={onRead}
        scanLabel="Scan patient code"
        pasteLabel="Paste the patient code"
        pastePlaceholder="Paste the one-time code"
      />
      {error && <Callout tone="danger">{error}</Callout>}
    </div>
  );
}

/** Step 3: the block reason (if any) in red, then every check with its outcome. */
function ReviewBody({ review }: { review: FillReview }) {
  return (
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
  );
}

interface QuantityBodyProps {
  quantity: string;
  limit: bigint | undefined;
  error: string | undefined;
  onQuantity: (value: string) => void;
  commandError: Error | null;
  queueError: string | null;
  batch: boolean;
  batchFull: boolean;
  queueing: boolean;
  committing: boolean;
  onSubmit: () => void;
}

/** Step 4: the quantity, then either "Add to batch" or "Dispense". */
function QuantityBody({
  quantity,
  limit,
  error,
  onQuantity,
  commandError,
  queueError,
  batch,
  batchFull,
  queueing,
  committing,
  onSubmit,
}: QuantityBodyProps) {
  return (
    <div className="grid gap-3 sm:max-w-sm">
      <QuantityField value={quantity} max={limit} error={error} onChange={onQuantity} />
      {commandError && <Callout tone="danger">{errorMessage(commandError)}</Callout>}
      {queueError && <Callout tone="danger">{queueError}</Callout>}
      {batch ? (
        <Button
          leadingIcon={<ListPlus aria-hidden />}
          loading={queueing}
          disabled={batchFull}
          onClick={onSubmit}
        >
          {batchFull ? "Batch is full" : "Add to batch"}
        </Button>
      ) : (
        <Button
          size="lg"
          leadingIcon={<Pill aria-hidden />}
          loading={committing}
          onClick={onSubmit}
        >
          {committing ? "Committing to the ledger…" : "Dispense"}
        </Button>
      )}
    </div>
  );
}

/** Step 5 (single fills only): the signed receipt for the patient to scan. */
function ReceiptBody({
  receipt,
  lot,
  onNext,
}: {
  receipt: SignedReceipt;
  lot: Lot | null;
  onNext: () => void;
}) {
  return (
    <div className="grid gap-4">
      <ReceiptView receipt={receipt} lot={lot ?? undefined} />
      <div className="flex justify-end border-t border-border pt-3">
        <Button leadingIcon={<UserRoundCheck aria-hidden />} onClick={onNext}>
          Next patient
        </Button>
      </div>
    </div>
  );
}
