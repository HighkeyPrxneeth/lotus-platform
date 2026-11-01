import { RotateCcw, Search } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { Button, Card, Field, Input, QrScanner, Select, Skeleton } from "@/design";
import { PublicLayout } from "@/app/public/PublicLayout";
import { errorMessage } from "@/lib/api/client";
import { useVerify } from "@/lib/api/queries";
import type { CodeNamespace } from "@/lib/api/types";
import { parsePackCode } from "@/lib/console/pack-code";
import { LotSummary } from "./LotSummary";
import { OutcomeBanner } from "./OutcomeBanner";
import { verifyOutcome } from "./outcome";

const namespaces = [
  { value: "NDC", label: "NDC", description: "US National Drug Code" },
  { value: "GTIN", label: "GTIN", description: "GS1 trade item number" },
  { value: "LOCAL", label: "Local", description: "Registry-specific code" },
];

function readQuery(params: URLSearchParams) {
  const code = params.get("code");
  const lot = params.get("lot");
  if (!code || !lot) return null;
  const namespace = (params.get("namespace") ?? "NDC") as CodeNamespace;
  return { code, lot, namespace };
}

/** Public, account-free check of a pack's registered lot, expiry, recall and custody by role. */
export default function VerifyPage() {
  const [params, setParams] = useSearchParams();
  const query = readQuery(params);
  const verify = useVerify(query);
  const [namespace, setNamespace] = useState<string>(query?.namespace ?? "NDC");
  const [code, setCode] = useState(query?.code ?? "");
  const [lot, setLot] = useState(query?.lot ?? "");
  const [scanError, setScanError] = useState<string>();
  const [errors, setErrors] = useState<{ code?: string; lot?: string }>({});

  // Keep the form in step with the URL when someone opens a pack link or uses back/forward.
  useEffect(() => {
    if (!query) return;
    setNamespace(query.namespace);
    setCode(query.code);
    setLot(query.lot);
  }, [query?.code, query?.lot, query?.namespace]);

  const check = (next: { code: string; lot: string; namespace: string }) =>
    setParams({ code: next.code.trim(), lot: next.lot.trim(), namespace: next.namespace });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = {
      code: code.trim() ? undefined : "Enter the product code printed on the pack.",
      lot: lot.trim() ? undefined : "Enter the lot (batch) number printed on the pack.",
    };
    setErrors(found);
    if (found.code || found.lot) return;
    check({ code, lot, namespace });
  };

  const onScan = (text: string) => {
    try {
      const pack = parsePackCode(text);
      setScanError(undefined);
      setErrors({});
      check({ code: pack.code, lot: pack.lotNumber, namespace: pack.namespace });
    } catch (error) {
      setScanError(errorMessage(error));
    }
  };

  const outcome = verifyOutcome(verify.data, verify.error);
  const result = verify.data;

  return (
    <PublicLayout>
      <div className="mx-auto w-full max-w-3xl px-4 pt-10 pb-20 sm:px-6 sm:pt-14">
        <p className="text-sm font-medium text-accent-text">
          Public verification · no account needed
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-fg">
          Check the record behind a medicine pack
        </h1>
        <p className="mt-3 max-w-2xl text-lg text-fg-muted">
          Confirm the lot is registered, in date and not recalled, and see how it moved through the
          supply chain. A registry check can’t prove a physical pack is genuine.
        </p>

        <Card className="mt-8 p-5 sm:p-6">
          <QrScanner
            onResult={onScan}
            scanLabel="Scan the pack"
            pastePlaceholder="Paste a pack link"
          />
          {scanError && (
            <p className="mt-2 text-sm text-danger-text" role="alert">
              {scanError}
            </p>
          )}
          <div className="my-5 flex items-center gap-3 text-sm text-fg-subtle">
            <span className="h-px flex-1 bg-border" />
            or type what’s printed on the pack
            <span className="h-px flex-1 bg-border" />
          </div>
          <form noValidate onSubmit={submit} className="grid gap-4 sm:grid-cols-[140px_1fr_1fr]">
            <Field label="Code type">
              <Select
                name="namespace"
                options={namespaces}
                value={namespace}
                onValueChange={setNamespace}
              />
            </Field>
            <Field label="Product code" error={errors.code}>
              <Input
                mono
                name="code"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                autoComplete="off"
              />
            </Field>
            <Field label="Lot number" error={errors.lot}>
              <Input
                mono
                name="lot"
                value={lot}
                onChange={(event) => setLot(event.target.value)}
                autoComplete="off"
              />
            </Field>
            <div className="flex justify-end sm:col-span-3">
              <Button
                type="submit"
                loading={verify.isFetching}
                leadingIcon={<Search aria-hidden />}
                className="w-full sm:w-auto"
              >
                Check this lot
              </Button>
            </div>
          </form>
        </Card>

        <div className="mt-8 grid gap-4" aria-live="polite">
          {verify.isFetching && !result && (
            <>
              <Skeleton className="h-28 rounded-xl" />
              <Skeleton className="h-48 rounded-xl" />
            </>
          )}
          {outcome && !(verify.isFetching && !result) && (
            <OutcomeBanner
              outcome={outcome}
              detail={outcome === "unknown" ? errorMessage(verify.error) : undefined}
              action={
                outcome === "offline" || outcome === "unknown" ? (
                  <Button
                    variant="secondary"
                    leadingIcon={<RotateCcw aria-hidden />}
                    onClick={() => verify.refetch()}
                  >
                    Try again
                  </Button>
                ) : undefined
              }
            />
          )}
          {result?.matches.map((match) => (
            <LotSummary
              key={match.id}
              lot={match}
              custody={result.custody}
              recall={result.recalls.find((recall) => recall.lotId === match.id)}
              checkedAt={result.checkedAt}
            />
          ))}
          {result && (
            <p className="text-sm text-fg-subtle">
              A copied label can pass this check. If the pack, seal or source seems wrong, ask a
              pharmacist before using it.
            </p>
          )}
        </div>
      </div>
    </PublicLayout>
  );
}
