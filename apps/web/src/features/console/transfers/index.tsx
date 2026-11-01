import { ArrowLeftRight, Check, ScrollText } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Button,
  Callout,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  Dialog,
  DialogClose,
  DialogContent,
  EmptyState,
  Hash,
  PageHeader,
  QrScanner,
  Section,
  StatusPill,
  type Column,
  toast,
} from "@/design";
import { useConsoleSection } from "@/app/console/useConsoleSection";
import { errorMessage } from "@/lib/api/client";
import { useCommand, useWorkspace } from "@/lib/api/queries";
import type { Permit } from "@/lib/api/types";
import { parsePermitCredential, type PermitCredential } from "@/lib/console/counter-code";
import { formatDate, formatQuantity, isExpired } from "@/lib/format";
import { orgName, stockRecipients, toUnits } from "@/lib/console/supply";
import { OrgPicker } from "../supply/fields";

function PermitStatus({ permit }: { permit: Permit }) {
  if (isExpired(permit.expiry)) return <StatusPill tone="warning">Expired</StatusPill>;
  if (toUnits(permit.balance) === 0n) return <StatusPill tone="neutral">Filled</StatusPill>;
  return <StatusPill tone="success">Active</StatusPill>;
}

const columns: Column<Permit>[] = [
  {
    id: "id",
    header: "Prescription",
    primary: true,
    cell: (permit) => <Hash value={permit.id} label="Prescription id" head={8} tail={6} />,
  },
  {
    id: "product",
    header: "Product",
    sortValue: (permit) => permit.code,
    cell: (permit) => (
      <span>
        {permit.namespace} <span className="font-mono text-xs">{permit.code}</span>
      </span>
    ),
  },
  {
    id: "balance",
    header: "Remaining",
    align: "right",
    sortValue: (permit) => BigInt(permit.balance),
    cell: (permit) => `${formatQuantity(permit.balance)} of ${formatQuantity(permit.quantity)}`,
  },
  {
    id: "expiry",
    header: "Valid until",
    sortValue: (permit) => permit.expiry,
    cell: (permit) => <span className="whitespace-nowrap">{formatDate(permit.expiry)}</span>,
  },
  { id: "status", header: "Status", cell: (permit) => <PermitStatus permit={permit} /> },
];

export default function TransfersSection() {
  const section = useConsoleSection();
  const { data: workspace, isPending } = useWorkspace();
  const command = useCommand();
  const [credential, setCredential] = useState<PermitCredential | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [target, setTarget] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [targetMissing, setTargetMissing] = useState(false);

  const permits = useMemo(() => workspace?.permits ?? [], [workspace]);
  const pharmacies = workspace ? stockRecipients(workspace, "pharmacy") : [];
  const permit = credential ? permits.find((item) => item.id === credential.permitId) : undefined;
  const blocked =
    !credential || !permit
      ? "This prescription isn’t held by your pharmacy. A prescription joins a pharmacy at its first fill, and only that pharmacy can transfer it."
      : isExpired(permit.expiry)
        ? "This prescription has expired, so there is nothing to transfer."
        : toUnits(permit.balance) === 0n
          ? "This prescription is fully filled, so there is nothing to transfer."
          : null;

  const read = (text: string) => {
    if (!workspace) return;
    try {
      setCredential(parsePermitCredential(text, workspace.network));
      setScanError(null);
      command.reset();
    } catch (error) {
      setScanError(errorMessage(error));
    }
  };
  const reset = () => {
    setCredential(null);
    setTarget("");
    setConfirming(false);
    command.reset();
  };
  const commit = () => {
    if (!credential) return;
    command.mutate(
      {
        name: "transferPermit",
        payload: {
          permitId: credential.permitId,
          permitSecret: credential.permitSecret,
          toOrgId: target,
        },
      },
      {
        onSuccess: () => {
          toast.success("Prescription transferred", {
            description: "This pharmacy can no longer fill it.",
          });
          reset();
        },
        onError: () => setConfirming(false),
      },
    );
  };

  return (
    <>
      <PageHeader title={section?.title} description={section?.description} />
      <Card className="max-w-2xl">
        <CardHeader
          icon={<ArrowLeftRight aria-hidden />}
          title="Transfer a prescription"
          description="The patient authorizes this by showing their prescription credential."
        />
        <CardBody className="grid gap-4">
          {!credential ? (
            <QrScanner
              onResult={read}
              scanLabel="Scan credential"
              pasteLabel="Paste the prescription credential"
              pastePlaceholder="Paste the credential"
            />
          ) : (
            <>
              <div className="flex items-center gap-3 rounded-md border border-border bg-surface-2/40 px-3 py-2.5">
                <Check className="size-4 shrink-0 text-success" aria-hidden />
                <div className="min-w-0 flex-1 text-base">
                  <div className="font-medium text-fg">Credential received</div>
                  {permit ? (
                    <div className="text-sm text-fg-muted tabular-nums">
                      {permit.namespace} {permit.code} · {formatQuantity(permit.balance)} of{" "}
                      {formatQuantity(permit.quantity)} units remain
                    </div>
                  ) : (
                    <div className="truncate text-sm text-fg-muted">
                      Prescription not found here
                    </div>
                  )}
                </div>
                <Button size="sm" variant="ghost" onClick={reset}>
                  Clear
                </Button>
              </div>
              {blocked ? (
                <Callout tone="warning">{blocked}</Callout>
              ) : (
                <>
                  <OrgPicker
                    label="Receiving pharmacy"
                    organizations={pharmacies}
                    value={target}
                    error={targetMissing ? "Choose the receiving pharmacy." : undefined}
                    hint={pharmacies.length ? undefined : "No other pharmacy is approved yet."}
                    onChange={(id) => {
                      setTarget(id);
                      setTargetMissing(false);
                    }}
                  />
                  <div>
                    <Button
                      leadingIcon={<ArrowLeftRight aria-hidden />}
                      onClick={() => (target ? setConfirming(true) : setTargetMissing(true))}
                    >
                      Transfer remaining balance
                    </Button>
                  </div>
                </>
              )}
            </>
          )}
          {scanError && <Callout tone="danger">{scanError}</Callout>}
          {command.error && <Callout tone="danger">{errorMessage(command.error)}</Callout>}
        </CardBody>
      </Card>
      <Section
        className="mt-8"
        title="Prescriptions at this pharmacy"
        description="Prescriptions you have filled at least once. They leave this list when transferred."
      >
        <DataTable
          caption="Prescriptions held by this pharmacy"
          columns={columns}
          rows={permits}
          rowKey={(item) => item.id}
          loading={isPending}
          skeletonRows={3}
          initialSort={{ id: "expiry", direction: "asc" }}
          empty={
            <EmptyState
              icon={<ScrollText aria-hidden />}
              title="No prescriptions here yet"
              description="A prescription appears here after its first fill at your counter."
            />
          }
        />
      </Section>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent
          size="sm"
          title="Transfer this prescription?"
          description={
            permit && workspace
              ? `${formatQuantity(permit.balance)} remaining units move to ${orgName(workspace, target)}. Your pharmacy can no longer fill it.`
              : undefined
          }
          footer={
            <>
              <DialogClose asChild>
                <Button variant="ghost">Cancel</Button>
              </DialogClose>
              <Button loading={command.isPending} onClick={commit}>
                {command.isPending ? "Committing…" : "Transfer"}
              </Button>
            </>
          }
        />
      </Dialog>
    </>
  );
}
