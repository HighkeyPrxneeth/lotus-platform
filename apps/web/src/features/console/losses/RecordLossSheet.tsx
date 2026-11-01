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
import { formatQuantity } from "@/lib/format";
import { quantityError, toUnits, type HeldLot } from "@/lib/console/supply";
import { useAttachment } from "@/lib/console/use-documents";
import { useForm, type FormErrors } from "@/lib/console/use-form";
import { FileField } from "../supply/FileField";
import { LotPicker, QuantityField } from "../supply/fields";
import { lossKinds, type LossEntry, type LossKind } from "./categories";
import { useLossLog } from "./use-loss-log";

const MAX_REASON = 300;

type Values = {
  lotId: string;
  bucket: "available" | "quarantine";
  kind: LossKind;
  quantity: string;
  reason: string;
};

export interface LossPreset {
  lotId: string;
  bucket: "available" | "quarantine";
  kind: LossKind;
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
  const log = useLossLog();
  const attach = useAttachment(false);
  const [evidence, setEvidence] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<unknown>(null);

  const limit = (lotId: string, bucket: Values["bucket"]) => {
    const held = lots.find(({ lot }) => lot.id === lotId);
    return held ? toUnits(held.stock[bucket]) : undefined;
  };

  const form = useForm<Values>(
    {
      lotId: preset?.lotId ?? "",
      bucket: preset?.bucket ?? "available",
      kind: preset?.kind ?? "Breakage",
      quantity: "",
      reason: "",
    },
    (values) => {
      const errors: FormErrors<Values> = {};
      if (!values.lotId) errors.lotId = "Choose the affected lot.";
      const quantity = quantityError(values.quantity, limit(values.lotId, values.bucket));
      if (quantity) errors.quantity = quantity;
      if (values.reason.trim().length < 10)
        errors.reason = "Describe what happened, in a sentence.";
      else if (values.reason.length > MAX_REASON)
        errors.reason = `Keep this under ${MAX_REASON} characters.`;
      return errors;
    },
  );
  const { values } = form;
  const units = /^[1-9][0-9]*$/.test(values.quantity) ? BigInt(values.quantity) : null;
  const bucketTotal = limit(values.lotId, values.bucket);

  const submit = async () => {
    setUploadError(null);
    let record = null;
    if (evidence) {
      setUploading(true);
      try {
        record = await attach(evidence);
      } catch (error) {
        setUploadError(error);
        return;
      } finally {
        setUploading(false);
      }
    }
    // The ledger entry has only a reason field, so the evidence digest travels inside it and is
    // anchored with the entry itself.
    const anchored = record ? ` Evidence ${record.name} sha256:${record.digest}` : "";
    command.mutate(
      {
        name: "shrinkage",
        payload: {
          lotId: values.lotId,
          bucket: values.bucket,
          quantity: values.quantity.trim(),
          reason: `${values.kind}: ${values.reason.trim()}${anchored}`,
        },
      },
      {
        onSuccess: async (response) => {
          const entry: LossEntry = {
            id: response.result.requestId,
            lotId: values.lotId,
            quantity: values.quantity.trim(),
            bucket: values.bucket,
            kind: values.kind,
            reason: values.reason.trim(),
            at: response.result.committedAt,
            ...(record
              ? { evidence: { id: record.id, name: record.name, digest: record.digest } }
              : {}),
          };
          // The loss itself is committed; only its itemized listing depends on this write.
          await log.append(entry).catch(() => undefined);
          toast.success("Loss recorded", { description: "It is now a permanent ledger entry." });
          onClose();
        },
      },
    );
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
              onValueChange={(value) => form.set("bucket", value as Values["bucket"])}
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
          <div className="rounded-md border border-border bg-surface-2/50 px-3 py-2.5 text-base">
            <div className="text-sm font-medium text-fg-muted">When this commits</div>
            <div className="mt-1 flex items-center gap-1.5 tabular-nums">
              <span className="text-fg-muted">
                {values.bucket === "available" ? "Available" : "Quarantine"}{" "}
                {formatQuantity(bucketTotal)}
              </span>
              <ArrowRight className="size-3.5 text-fg-subtle" aria-hidden />
              <span className="font-medium text-fg">{formatQuantity(bucketTotal - units)}</span>
            </div>
          </div>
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
          {uploading ? "Storing evidence…" : command.isPending ? "Committing…" : "Record loss"}
        </Button>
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
