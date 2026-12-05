/**
 * The prescription form on the "Issue a permit" page. A permit authorizes a product and quantity
 * until a date. It names no patient: it carries a fresh one-time secret, and only a hash of that
 * secret goes to the ledger.
 */
import { newPermit } from "@lotus/zk";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { Button, Callout, Field, Input, Select, toast } from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useCommand } from "@/lib/api/queries";
import type { Permit, Workspace } from "@/lib/api/types";
import { endOfDay, formatQuantity } from "@/lib/format";
import { permitCredential, type PermitCredential } from "@/lib/console/permit-credential";
import { productsOf, type Product } from "@/lib/console/permits";

/** The product menu's value for "Another product", which reveals the manual code fields. */
const OTHER_PRODUCT = "other";
const DAY_MS = 86_400_000;

/** A time as "yyyy-mm-dd" (in UTC), the value format of a date input. */
const toDateInputValue = (ms: number) => new Date(ms).toISOString().slice(0, 10);

interface IssueErrors {
  product?: string;
  code?: string;
  quantity?: string;
  expiry?: string;
}

function issueErrors(inputs: {
  enteringCode: boolean;
  product: Product | undefined;
  code: string;
  quantity: string;
  expiry: string;
}): IssueErrors {
  const errors: IssueErrors = {};
  if (!inputs.enteringCode && !inputs.product) errors.product = "Choose a product.";
  if (inputs.enteringCode && !inputs.code.trim()) errors.code = "Enter the product code.";
  // A positive whole number of at most 18 digits, with no leading zero.
  if (!/^[1-9][0-9]{0,17}$/.test(inputs.quantity))
    errors.quantity = "Enter a positive whole number of base units.";
  if (!inputs.expiry) errors.expiry = "Choose the last valid day.";
  else if (endOfDay(inputs.expiry) * 1000 <= Date.now())
    errors.expiry = "Choose a date in the future.";
  return errors;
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
  const [expiry, setExpiry] = useState(() => toDateInputValue(Date.now() + 30 * DAY_MS));
  const [errors, setErrors] = useState<IssueErrors>({});
  const command = useCommand<{ permit: Permit }>();
  // A retry of the same prescription must reuse its credential, or it could record a second permit.
  const lastAttempt = useRef<{
    fingerprint: string;
    credential: ReturnType<typeof newPermit>;
  }>(null);

  const product = products.find((candidate) => candidate.key === productKey);
  // The code is typed in by hand for "Another product", or when no product is registered at all.
  const enteringCode = productKey === OTHER_PRODUCT || products.length === 0;

  const validate = () => {
    const nextErrors = issueErrors({ enteringCode, product, code, quantity, expiry });
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!validate()) return;
    const fields = {
      code: enteringCode ? code.trim() : product!.code,
      namespace: enteringCode ? namespace : product!.namespace,
      quantity,
      expiry: endOfDay(expiry),
    };
    // newPermit makes a random permit secret and its holder commitment (a keccak-256 hash of the
    // secret). Only the commitment is sent; the secret goes to the patient in the handover.
    const fingerprint = JSON.stringify(fields);
    if (lastAttempt.current?.fingerprint !== fingerprint)
      lastAttempt.current = { fingerprint, credential: newPermit() };
    const { credential } = lastAttempt.current;
    command.mutate(
      { name: "issuePermit", payload: { ...fields, holderCommit: credential.holderCommit } },
      {
        onSuccess: ({ result }) => {
          lastAttempt.current = null;
          onIssued(permitCredential(result.permit, credential.permitSecret, workspace.network));
          setQuantity("");
          toast.success("Permit committed to the ledger");
        },
      },
    );
  };

  const recalledLotCount = product?.recalledLots ?? 0;

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      {products.length > 0 && (
        <Field label="Product" required error={errors.product}>
          <Select
            value={productKey}
            onValueChange={setProductKey}
            placeholder="Choose a registered product"
            options={[
              ...products.map((registered) => ({
                value: registered.key,
                label: registered.name,
                description: `${registered.namespace} ${registered.code}`,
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
      {recalledLotCount > 0 && (
        <Callout tone="warning" title="This product has a recalled lot">
          {recalledLotCount} of {product!.lots} lots are recalled. Pharmacies can’t dispense those
          lots, but this permit stays valid for other lots of the product.
        </Callout>
      )}
      {enteringCode && (
        <div className="grid gap-4 sm:grid-cols-[120px_minmax(0,1fr)]">
          <Field label="Code type" required>
            <Select
              value={namespace}
              onValueChange={setNamespace}
              options={["NDC", "GTIN", "LOCAL"].map((value) => ({ value, label: value }))}
            />
          </Field>
          <Field label="Product code" required error={errors.code}>
            <Input
              mono
              value={code}
              onChange={(event) => setCode(event.target.value)}
              autoComplete="off"
            />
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
            onChange={(event) => setQuantity(event.target.value.trim())}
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
            min={toDateInputValue(Date.now())}
            onChange={(event) => setExpiry(event.target.value)}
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
