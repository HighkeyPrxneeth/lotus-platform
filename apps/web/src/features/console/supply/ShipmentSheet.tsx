import { useId, useState } from "react";
import { ArrowRight, Send } from "lucide-react";
import { Button, Callout, Field, Sheet, SheetClose, SheetContent, Textarea, toast } from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useCommand, useWorkspace } from "@/lib/api/queries";
import type { Organization, Shipment } from "@/lib/api/types";
import { formatQuantity } from "@/lib/format";
import {
  quantityError,
  returnLimit,
  returnSource,
  supplierOf,
  toUnits,
  type HeldLot,
} from "@/lib/console/supply";
import { useAttachment } from "@/lib/console/use-documents";
import { useForm, type FormErrors } from "@/lib/console/use-form";
import { FileField } from "./FileField";
import { LotPicker, OrgPicker, QuantityField } from "./fields";

export interface ShipmentSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: "shipment" | "return";
  title: string;
  description: string;
  submitLabel: string;
  recipientLabel: string;
  recipients: Organization[];
  lots: HeldLot[];
  defaultLotId?: string;
  onCommitted?: (shipment: Shipment) => void;
}

type Values = { lotId: string; toOrgId: string; quantity: string; reason: string };

function ShipmentForm({
  onOpenChange,
  kind,
  submitLabel,
  recipientLabel,
  recipients,
  lots,
  defaultLotId,
  onCommitted,
}: Omit<ShipmentSheetProps, "open" | "title" | "description">) {
  const formId = useId();
  const { data: workspace } = useWorkspace();
  const command = useCommand<{ shipment: Shipment }>();
  const attach = useAttachment(false);
  const [manifest, setManifest] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<unknown>(null);
  const isReturn = kind === "return";

  const limitFor = (lotId: string) => {
    const held = lots.find(({ lot }) => lot.id === lotId);
    if (!held) return undefined;
    return isReturn ? returnLimit(held.stock) : toUnits(held.stock.available);
  };
  const supplierDefault = (lotId: string) => {
    if (!isReturn || !workspace) return "";
    const supplier = supplierOf(workspace, lotId);
    return recipients.some((org) => org.id === supplier) ? supplier! : "";
  };

  const form = useForm<Values>(
    {
      lotId: defaultLotId ?? "",
      toOrgId: defaultLotId ? supplierDefault(defaultLotId) : "",
      quantity: "",
      reason: "",
    },
    (values) => {
      const errors: FormErrors<Values> = {};
      if (!values.lotId) errors.lotId = "Choose the lot to send.";
      if (!values.toOrgId) errors.toOrgId = "Choose who receives it.";
      const quantity = quantityError(values.quantity, limitFor(values.lotId));
      if (quantity) errors.quantity = quantity;
      if (isReturn && values.reason.trim().length < 3)
        errors.reason = "Say why this stock is going back.";
      return errors;
    },
  );

  const { values } = form;
  const held = lots.find(({ lot }) => lot.id === values.lotId);
  const units = /^[1-9][0-9]*$/.test(values.quantity) ? BigInt(values.quantity) : null;
  const source = held && units && isReturn ? returnSource(held.stock, units) : "available";
  const pending = uploading || command.isPending;

  const send = async () => {
    setUploadError(null);
    let documentId: string | undefined;
    if (manifest) {
      setUploading(true);
      try {
        documentId = (await attach(manifest))?.id;
      } catch (error) {
        setUploadError(error);
        return;
      } finally {
        setUploading(false);
      }
    }
    command.mutate(
      {
        name: "ship",
        payload: {
          lotId: values.lotId,
          toOrgId: values.toOrgId,
          quantity: values.quantity.trim(),
          kind,
          ...(isReturn ? { reason: values.reason.trim() } : {}),
          ...(documentId ? { documentId } : {}),
        },
      },
      {
        onSuccess: (response) => {
          toast.success(isReturn ? "Return dispatched" : "Shipment committed", {
            description: "Units stay in transit until the recipient decides.",
          });
          onOpenChange(false);
          onCommitted?.(response.result.shipment);
        },
      },
    );
  };

  return (
    <>
      <form id={formId} onSubmit={form.submit(send)} className="grid gap-4 p-4" noValidate>
        <LotPicker
          label={isReturn ? "Stock to return" : "Stock to send"}
          lots={lots}
          value={values.lotId}
          error={form.errors.lotId}
          onChange={(lotId) => {
            form.set("lotId", lotId);
            if (!values.toOrgId) form.set("toOrgId", supplierDefault(lotId));
          }}
          describe={({ stock }) =>
            isReturn
              ? `${formatQuantity(stock.available)} available · ${formatQuantity(stock.quarantine)} quarantined`
              : `${formatQuantity(stock.available)} available`
          }
        />
        <OrgPicker
          label={recipientLabel}
          organizations={recipients}
          value={values.toOrgId}
          error={form.errors.toOrgId}
          onChange={(id) => form.set("toOrgId", id)}
        />
        <QuantityField
          value={values.quantity}
          max={limitFor(values.lotId)}
          error={form.errors.quantity}
          onBlur={form.text("quantity").onBlur}
          onChange={(value) => form.set("quantity", value)}
        />
        {isReturn && (
          <Field label="Return reason" required error={form.errors.reason}>
            <Textarea rows={3} {...form.text("reason")} placeholder="Damaged cartons, recall…" />
          </Field>
        )}
        <FileField
          label="Shipping manifest"
          hint="Optional. Visible to your organization, regulators and auditors."
          file={manifest}
          onChange={setManifest}
          accept=".pdf,.png,.jpg,.jpeg,.txt,.csv"
        />
        {units && held && !form.errors.quantity && (
          <div className="rounded-md border border-border bg-surface-2/50 px-3 py-2.5 text-base">
            <div className="text-sm font-medium text-fg-muted">When this commits</div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-fg tabular-nums">
              {formatQuantity(units)} units
              <span className="text-fg-muted">
                leave {source === "quarantine" ? "quarantine" : "available"}
              </span>
              <ArrowRight className="size-3.5 text-fg-subtle" aria-hidden />
              <span className="text-fg-muted">in transit until the recipient decides</span>
            </div>
          </div>
        )}
        {Boolean(command.error || uploadError) && (
          <Callout tone="danger">{errorMessage(command.error ?? uploadError)}</Callout>
        )}
      </form>
      <div className="flex justify-end gap-2 border-t border-border px-4 py-3">
        <SheetClose asChild>
          <Button variant="ghost">Cancel</Button>
        </SheetClose>
        <Button type="submit" form={formId} loading={pending} leadingIcon={<Send aria-hidden />}>
          {uploading ? "Storing manifest…" : command.isPending ? "Committing…" : submitLabel}
        </Button>
      </div>
    </>
  );
}

/** Commits a `ship` from a chosen lot: used for shipments, forwarding and returns. */
export function ShipmentSheet({
  open,
  onOpenChange,
  title,
  description,
  ...form
}: ShipmentSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title={title} description={description}>
        <div className="flex min-h-full flex-col justify-between">
          <ShipmentForm onOpenChange={onOpenChange} {...form} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
