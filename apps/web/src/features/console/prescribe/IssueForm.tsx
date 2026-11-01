import { newPermit } from "@lotus/zk";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { Button, Callout, Field, Input, Select, toast } from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useCommand } from "@/lib/api/queries";
import type { Permit, Workspace } from "@/lib/api/types";
import { formatQuantity } from "@/lib/format";
import { permitCredential, type PermitCredential } from "@/lib/console/permit-credential";
import { productsOf } from "@/lib/console/permits";

const OTHER_PRODUCT = "other";
const DAY_MS = 86_400_000;

const dateInput = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const endOfDay = (date: string) => Math.floor(new Date(`${date}T23:59:59`).getTime() / 1000);

interface Errors {
  product?: string;
  code?: string;
  quantity?: string;
  expiry?: string;
}

export function IssueForm({
  workspace,
  onIssued,
  handoverOpen,
}: {
  workspace: Workspace;
  onIssued: (credential: PermitCredential) => void;
  /** The last permit's one-time secret is still on screen, and a new permit would replace it. */
  handoverOpen: boolean;
}) {
  const products = useMemo(() => productsOf(workspace.lots), [workspace.lots]);
  const [productKey, setProductKey] = useState("");
  const [namespace, setNamespace] = useState("NDC");
  const [code, setCode] = useState("");
  const [quantity, setQuantity] = useState("");
  const [expiry, setExpiry] = useState(() => dateInput(Date.now() + 30 * DAY_MS));
  const [errors, setErrors] = useState<Errors>({});
  const command = useCommand<{ permit: Permit }>();
  // A retry of the same prescription must reuse its credential, or it could record a second permit.
  const attempt = useRef<{ fingerprint: string; credential: ReturnType<typeof newPermit> }>(null);

  const product = products.find((p) => p.key === productKey);
  const manual = productKey === OTHER_PRODUCT || products.length === 0;

  const validate = () => {
    const next: Errors = {};
    if (!manual && !product) next.product = "Choose a product.";
    if (manual && !code.trim()) next.code = "Enter the product code.";
    if (!/^[1-9][0-9]{0,17}$/.test(quantity))
      next.quantity = "Enter a positive whole number of base units.";
    if (!expiry) next.expiry = "Choose the last valid day.";
    else if (endOfDay(expiry) * 1000 <= Date.now()) next.expiry = "Choose a date in the future.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!validate()) return;
    const fields = {
      code: manual ? code.trim() : product!.code,
      namespace: manual ? namespace : product!.namespace,
      quantity,
      expiry: endOfDay(expiry),
    };
    const fingerprint = JSON.stringify(fields);
    if (attempt.current?.fingerprint !== fingerprint)
      attempt.current = { fingerprint, credential: newPermit() };
    const { credential } = attempt.current;
    command.mutate(
      { name: "issuePermit", payload: { ...fields, holderCommit: credential.holderCommit } },
      {
        onSuccess: ({ result }) => {
          attempt.current = null;
          onIssued(permitCredential(result.permit, credential.permitSecret, workspace.network));
          setQuantity("");
          toast.success("Permit committed to the ledger");
        },
      },
    );
  };

  const recalled = product?.recalledLots ?? 0;

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      {products.length > 0 && (
        <Field label="Product" required error={errors.product}>
          <Select
            value={productKey}
            onValueChange={setProductKey}
            placeholder="Choose a registered product"
            options={[
              ...products.map((p) => ({
                value: p.key,
                label: p.name,
                description: `${p.namespace} ${p.code}`,
              })),
              {
                value: OTHER_PRODUCT,
                label: "Another product",
                description: "Enter its code yourself",
              },
            ]}
          />
        </Field>
      )}
      {recalled > 0 && (
        <Callout tone="warning" title="This product has a recalled lot">
          {recalled} of {product!.lots} lots are recalled. Pharmacies can’t dispense those lots, but
          this permit stays valid for other lots of the product.
        </Callout>
      )}
      {manual && (
        <div className="grid gap-4 sm:grid-cols-[120px_minmax(0,1fr)]">
          <Field label="Code type" required>
            <Select
              value={namespace}
              onValueChange={setNamespace}
              options={["NDC", "GTIN", "LOCAL"].map((value) => ({ value, label: value }))}
            />
          </Field>
          <Field label="Product code" required error={errors.code}>
            <Input mono value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" />
          </Field>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Quantity"
          required
          error={errors.quantity}
          hint={/^\d+$/.test(quantity) ? `${formatQuantity(quantity)} base units` : "In base units"}
        >
          <Input
            inputMode="numeric"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value.trim())}
            autoComplete="off"
          />
        </Field>
        <Field
          label="Valid through"
          required
          error={errors.expiry}
          hint="Expires at the end of this day"
        >
          <Input
            type="date"
            value={expiry}
            min={dateInput(Date.now())}
            onChange={(e) => setExpiry(e.target.value)}
          />
        </Field>
      </div>
      {command.isError && (
        <Callout tone="danger" title="The permit was not issued">
          {errorMessage(command.error)}
        </Callout>
      )}
      <div>
        <Button type="submit" loading={command.isPending} disabled={handoverOpen}>
          {command.isPending ? "Waiting for the ledger" : "Sign and issue permit"}
        </Button>
        {handoverOpen && (
          <p className="mt-2 text-sm text-fg-muted">
            Finish the open handover first. Its secret can’t be shown again once it’s replaced.
          </p>
        )}
      </div>
    </form>
  );
}
