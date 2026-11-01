import { PackagePlus } from "lucide-react";
import { useId, useState } from "react";
import {
  Button,
  Callout,
  Field,
  Input,
  Select,
  Sheet,
  SheetClose,
  SheetContent,
  toast,
} from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useCommand } from "@/lib/api/queries";
import type { CodeNamespace, Lot, Workspace } from "@/lib/api/types";
import { quantityError } from "@/lib/console/supply";
import { useAttachment } from "@/lib/console/use-documents";
import { useForm, type FormErrors } from "@/lib/console/use-form";
import { FileField } from "../supply/FileField";
import { QuantityField } from "../supply/fields";

type Values = {
  namespace: CodeNamespace;
  code: string;
  name: string;
  lotNumber: string;
  expiry: string;
  quantity: string;
};

const namespaces: { value: CodeNamespace; label: string; description: string }[] = [
  { value: "NDC", label: "NDC", description: "US National Drug Code" },
  { value: "GTIN", label: "GTIN", description: "Global Trade Item Number" },
  { value: "LOCAL", label: "LOCAL", description: "Your internal product code" },
];

const endOfDay = (date: string) => Math.floor(new Date(`${date}T23:59:59`).getTime() / 1000);

function RegisterForm({
  workspace,
  onOpenChange,
  onRegistered,
}: {
  workspace: Workspace;
  onOpenChange: (open: boolean) => void;
  onRegistered: (lot: Lot) => void;
}) {
  const formId = useId();
  const command = useCommand<{ lot: Lot }>();
  const attach = useAttachment(true);
  const [certificate, setCertificate] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<unknown>(null);

  const form = useForm<Values>(
    { namespace: "NDC", code: "", name: "", lotNumber: "", expiry: "", quantity: "" },
    (values) => {
      const errors: FormErrors<Values> = {};
      if (!values.code.trim()) errors.code = "Enter the product code.";
      if (!values.name.trim()) errors.name = "Enter the medicine name and strength.";
      if (!values.lotNumber.trim()) errors.lotNumber = "Enter the lot number on the pack.";
      else if (
        workspace.lots.some(
          (lot) =>
            lot.manufacturerId === workspace.user.orgId &&
            lot.namespace === values.namespace &&
            lot.code === values.code.trim() &&
            lot.lotNumber === values.lotNumber.trim(),
        )
      )
        errors.lotNumber = "You already registered this product and lot.";
      if (!values.expiry) errors.expiry = "Choose the expiry date.";
      else if (endOfDay(values.expiry) * 1000 <= Date.now())
        errors.expiry = "Expiry must be in the future.";
      const quantity = quantityError(values.quantity);
      if (quantity) errors.quantity = quantity;
      return errors;
    },
  );

  const submit = async (values: Values) => {
    setUploadError(null);
    let documentId: string | undefined;
    if (certificate) {
      setUploading(true);
      try {
        documentId = (await attach(certificate))?.id;
      } catch (error) {
        setUploadError(error);
        return;
      } finally {
        setUploading(false);
      }
    }
    command.mutate(
      {
        name: "registerLot",
        payload: {
          namespace: values.namespace,
          code: values.code.trim(),
          name: values.name.trim(),
          lotNumber: values.lotNumber.trim(),
          quantity: values.quantity.trim(),
          expiry: endOfDay(values.expiry),
          ...(documentId ? { documentId } : {}),
        },
      },
      {
        onSuccess: (response) => {
          toast.success("Lot registered", {
            description: "Initial units are in your available stock.",
          });
          onOpenChange(false);
          onRegistered(response.result.lot);
        },
      },
    );
  };

  return (
    <div className="flex min-h-full flex-col justify-between">
      <form id={formId} onSubmit={form.submit(submit)} className="grid gap-4 p-4" noValidate>
        <div className="grid grid-cols-[112px_1fr] gap-3">
          <Field label="Namespace" required>
            <Select
              options={namespaces}
              value={form.values.namespace}
              onValueChange={(value) => form.set("namespace", value as CodeNamespace)}
            />
          </Field>
          <Field label="Product code" required error={form.errors.code}>
            <Input mono autoComplete="off" {...form.text("code")} placeholder="0093-3109" />
          </Field>
        </div>
        <Field label="Medicine name" required error={form.errors.name}>
          <Input autoComplete="off" {...form.text("name")} placeholder="Amoxicillin 500 mg" />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Lot number" required error={form.errors.lotNumber}>
            <Input mono autoComplete="off" {...form.text("lotNumber")} placeholder="A24117" />
          </Field>
          <Field label="Expiry date" required error={form.errors.expiry}>
            <Input type="date" {...form.text("expiry")} />
          </Field>
        </div>
        <QuantityField
          label="Initial base units"
          hint="Tablets, capsules or vials. The ledger stores whole units."
          value={form.values.quantity}
          error={form.errors.quantity}
          onBlur={form.text("quantity").onBlur}
          onChange={(value) => form.set("quantity", value)}
        />
        <FileField
          label="Certificate of analysis"
          hint="Optional. Public: its digest is anchored on the ledger."
          file={certificate}
          onChange={setCertificate}
          accept=".pdf,.png,.jpg,.jpeg,.txt"
        />
        <Callout tone="neutral">
          A lot’s identity is permanent once committed. Check the product code and lot number
          against the batch record.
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
          loading={uploading || command.isPending}
          leadingIcon={<PackagePlus aria-hidden />}
        >
          {uploading ? "Storing certificate…" : command.isPending ? "Committing…" : "Register lot"}
        </Button>
      </div>
    </div>
  );
}

export function RegisterLotSheet({
  open,
  onOpenChange,
  workspace,
  onRegistered,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspace: Workspace;
  onRegistered: (lot: Lot) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="Register a lot"
        description="Creates the batch identity and issues its units to your available stock."
      >
        <RegisterForm
          workspace={workspace}
          onOpenChange={onOpenChange}
          onRegistered={onRegistered}
        />
      </SheetContent>
    </Sheet>
  );
}
