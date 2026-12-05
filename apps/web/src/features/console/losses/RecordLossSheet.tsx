/**
 * The "Record a loss" side sheet (manufacturer, distributor, pharmacy). It writes units off the
 * organization's available or quarantined stock with a reason and optional evidence file. The
 * Returns screen opens it too, preset for destroying quarantined stock.
 */
import { ArrowRight, PackageX } from "lucide-react";
import { useId, useState } from "react";
import {
  Button,
  Callout,
  Field,
  Select,
  Sheet,
  SheetClose,
  SheetContent,
  Textarea,
  toast,
} from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useCommand } from "@/lib/api/queries";
import type { DocumentRecord } from "@/lib/api/types";
import { formatQuantity } from "@/lib/format";
import { quantityError, toUnits, type HeldLot } from "@/lib/console/supply";
import { useAttachment } from "@/lib/console/use-documents";
import { useForm, type FormErrors } from "@/lib/console/use-form";
import { FileField } from "../supply/FileField";
import { LotPicker, QuantityField } from "../supply/fields";
import { lossKinds, type LossEntry, type LossKind } from "./categories";
import { useLossLog } from "./use-loss-log";

/** Longest reason the form accepts. */
const MAX_REASON = 300;

type LossFormValues = {
  lotId: string;
  bucket: "available" | "quarantine";
  kind: LossKind;
  quantity: string;
  reason: string;
};

type StockBucket = LossFormValues["bucket"];

/** Starting choices when the sheet is opened for a known lot (for example from Returns). */
export interface LossPreset {
  lotId: string;
  bucket: "available" | "quarantine";
  kind: LossKind;
}

/** Units the organization holds of a lot in one stock bucket, or undefined for an unknown lot. */
function unitsInBucket(lots: HeldLot[], lotId: string, bucket: StockBucket) {
  const held = lots.find(({ lot }) => lot.id === lotId);
  return held ? toUnits(held.stock[bucket]) : undefined;
}

function lossFormErrors(
  values: LossFormValues,
  limit: bigint | undefined,
): FormErrors<LossFormValues> {
  const errors: FormErrors<LossFormValues> = {};
  if (!values.lotId) errors.lotId = "Choose the affected lot.";
  const quantity = quantityError(values.quantity, limit);
  if (quantity) errors.quantity = quantity;
  if (values.reason.trim().length < 10) errors.reason = "Describe what happened, in a sentence.";
  else if (values.reason.length > MAX_REASON)
    errors.reason = `Keep this under ${MAX_REASON} characters.`;
  return errors;
}

/**
 * The reason text written to the ledger: "Kind: what happened", plus the evidence file's name and
 * SHA-256 digest when there is one. The ledger entry has only a reason field, so the digest travels
 * inside it and is anchored (permanently recorded) with the entry itself. `lossEntries` in
 * categories.ts reads this format back.
 */
function ledgerReason(values: LossFormValues, evidence: DocumentRecord | null) {
  const evidenceNote = evidence ? ` Evidence ${evidence.name} sha256:${evidence.digest}` : "";
  return `${values.kind}: ${values.reason.trim()}${evidenceNote}`;
}

/** The entry kept in this user's private log, which also remembers the link to the evidence. */
function lossLogEntry(
  values: LossFormValues,
  evidence: DocumentRecord | null,
  committed: { requestId: string; committedAt: number },
): LossEntry {
  return {
    id: committed.requestId,
    lotId: values.lotId,
    quantity: values.quantity.trim(),
    bucket: values.bucket,
    kind: values.kind,
    reason: values.reason.trim(),
    at: committed.committedAt,
    ...(evidence
      ? { evidence: { id: evidence.id, name: evidence.name, digest: evidence.digest } }
      : {}),
  };
}

function submitLabel(uploading: boolean, committing: boolean) {
  if (uploading) return "Storing evidence…";
  if (committing) return "Committing…";
  return "Record loss";
}

function LossForm({
  lots,
  preset,
  onClose,
}: {
  lots: HeldLot[];
  preset?: LossPreset;
  onClose: () => void;
}) {
  const formId = useId();
  const command = useCommand();
  const lossLog = useLossLog();
  const attach = useAttachment(false);
  const [evidence, setEvidence] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<unknown>(null);

  const form = useForm<LossFormValues>(
    {
      lotId: preset?.lotId ?? "",
      bucket: preset?.bucket ?? "available",
      kind: preset?.kind ?? "Breakage",
      quantity: "",
      reason: "",
    },
    (values) => lossFormErrors(values, unitsInBucket(lots, values.lotId, values.bucket)),
  );
  const { values } = form;
  // The quantity as a number once it is a whole number of at least 1, for the preview below.
  const units = /^[1-9][0-9]*$/.test(values.quantity) ? BigInt(values.quantity) : null;
  const bucketTotal = unitsInBucket(lots, values.lotId, values.bucket);

  const commitLoss = (evidenceRecord: DocumentRecord | null) => {
    command.mutate(
      {
        name: "shrinkage",
        payload: {
          lotId: values.lotId,
          bucket: values.bucket,
          quantity: values.quantity.trim(),
          reason: ledgerReason(values, evidenceRecord),
        },
      },
      {
        onSuccess: async (response) => {
          const entry = lossLogEntry(values, evidenceRecord, response.result);
          // The loss itself is committed; only its itemized listing depends on this write.
          await lossLog.append(entry).catch(() => undefined);
          toast.success("Loss recorded", { description: "It is now a permanent ledger entry." });
          onClose();
        },
      },
    );
  };

  // The evidence file (if any) is stored first, so its digest can go into the ledger entry.
  const submit = async () => {
    setUploadError(null);
    let evidenceRecord = null;
    if (evidence) {
      setUploading(true);
      try {
        evidenceRecord = await attach(evidence);
      } catch (error) {
        setUploadError(error);
        return;
      } finally {
        setUploading(false);
      }
    }
    commitLoss(evidenceRecord);
  };

  return (
    <div className="flex min-h-full flex-col justify-between">
      <form id={formId} onSubmit={form.submit(submit)} className="grid gap-4 p-4" noValidate>
        <LotPicker
          lots={lots}
          value={values.lotId}
          error={form.errors.lotId}
          onChange={(lotId) => form.set("lotId", lotId)}
          describe={({ stock }) =>
            `${formatQuantity(stock.available)} available · ${formatQuantity(stock.quarantine)} quarantined`
          }
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="What happened" required>
            <Select
              options={[...lossKinds]}
              value={values.kind}
              onValueChange={(value) => form.set("kind", value as LossKind)}
            />
          </Field>
          <Field label="Taken from" required>
            <Select
              options={[
                { value: "available", label: "Available stock" },
                { value: "quarantine", label: "Quarantine" },
              ]}
              value={values.bucket}
              onValueChange={(value) => form.set("bucket", value as StockBucket)}
            />
          </Field>
        </div>
        <QuantityField
          value={values.quantity}
          max={bucketTotal}
          error={form.errors.quantity}
          onBlur={form.text("quantity").onBlur}
          onChange={(value) => form.set("quantity", value)}
        />
        <Field
          label="Reason"
          required
          error={form.errors.reason}
          hint="Say what happened, when, and who witnessed it."
        >
          <Textarea rows={3} {...form.text("reason")} />
        </Field>
        <FileField
          label="Evidence"
          hint="Optional. A photo or disposal record. Its digest joins the ledger entry."
          file={evidence}
          onChange={setEvidence}
          accept=".pdf,.png,.jpg,.jpeg,.txt"
        />
        {units && bucketTotal !== undefined && !form.errors.quantity && units <= bucketTotal && (
          <BucketPreview bucket={values.bucket} before={bucketTotal} units={units} />
        )}
        <Callout tone="warning">
          This can’t be edited or erased. If you make a mistake, it stays on record.
        </Callout>
        {Boolean(command.error || uploadError) && (
          <Callout tone="danger">{errorMessage(command.error ?? uploadError)}</Callout>
        )}
      </form>
      <div className="flex justify-end gap-2 border-t border-border px-4 py-3">
        <SheetClose asChild>
          <Button variant="ghost">Cancel</Button>
        </SheetClose>
        <Button
          type="submit"
          form={formId}
          variant="danger"
          loading={uploading || command.isPending}
          leadingIcon={<PackageX aria-hidden />}
        >
          {submitLabel(uploading, command.isPending)}
        </Button>
      </div>
    </div>
  );
}

/** "When this commits": the bucket's count now and after the loss. */
function BucketPreview({
  bucket,
  before,
  units,
}: {
  bucket: StockBucket;
  before: bigint;
  units: bigint;
}) {
  return (
    <div className="rounded-md border border-border bg-surface-2/50 px-3 py-2.5 text-base">
      <div className="text-sm font-medium text-fg-muted">When this commits</div>
      <div className="mt-1 flex items-center gap-1.5 tabular-nums">
        <span className="text-fg-muted">
          {bucket === "available" ? "Available" : "Quarantine"} {formatQuantity(before)}
        </span>
        <ArrowRight className="size-3.5 text-fg-subtle" aria-hidden />
        <span className="font-medium text-fg">{formatQuantity(before - units)}</span>
      </div>
    </div>
  );
}

export function RecordLossSheet({
  open,
  onOpenChange,
  lots,
  preset,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lots: HeldLot[];
  preset?: LossPreset;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="Record a loss"
        description="Writes units off your stock with a documented reason."
      >
        <LossForm lots={lots} preset={preset} onClose={() => onOpenChange(false)} />
      </SheetContent>
    </Sheet>
  );
}
