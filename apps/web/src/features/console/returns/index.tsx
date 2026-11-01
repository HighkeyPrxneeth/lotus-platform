import { Check, PackageX, ShieldCheck, Undo2, X } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Button,
  DataTable,
  EmptyState,
  PageHeader,
  Section,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  type Column,
} from "@/design";
import { useConsoleSection } from "@/app/console/useConsoleSection";
import { useWorkspace } from "@/lib/api/queries";
import type { Shipment, Workspace } from "@/lib/api/types";
import { formatQuantity } from "@/lib/format";
import { heldLots, returnableLots, stockRecipients, toUnits, type HeldLot } from "@/lib/console/supply";
import { DecisionDialog, type Decision } from "../supply/DecisionDialog";
import { LotCell, LotStatus } from "../supply/LotCell";
import { ShipmentList, shipmentColumns } from "../supply/ShipmentList";
import { ShipmentSheet } from "../supply/ShipmentSheet";
import { RecordLossSheet, type LossPreset } from "../losses/RecordLossSheet";

const reasonColumn: Column<Shipment> = {
  id: "reason",
  header: "Reason",
  cell: (s) => <span className="line-clamp-2 min-w-32 text-fg-muted">{s.reason || "None"}</span>,
};

const outcomeColumn: Column<Shipment> = {
  id: "outcome",
  header: "Recipient’s note",
  hideOnMobile: true,
  cell: (s) =>
    s.resolution ? <span className="line-clamp-2 min-w-32 text-fg-muted">{s.resolution}</span> : "",
};

function waitingColumns(
  workspace: Workspace,
  decide: (decision: Decision) => void,
): Column<Shipment>[] {
  return [
    ...shipmentColumns(workspace, "from").filter((column) => column.id !== "status"),
    reasonColumn,
    {
      id: "decide",
      header: <span className="sr-only">Decision</span>,
      align: "right",
      cell: (shipment) => (
        <div className="flex justify-end gap-2">
          <Button
            size="sm"
            variant="secondary"
            leadingIcon={<X aria-hidden />}
            aria-label={`Reject return of ${formatQuantity(shipment.quantity)} units`}
            onClick={() => decide({ shipment, action: "reject" })}
          >
            Reject
          </Button>
          <Button
            size="sm"
            leadingIcon={<Check aria-hidden />}
            aria-label={`Accept return of ${formatQuantity(shipment.quantity)} units`}
            onClick={() => decide({ shipment, action: "accept" })}
          >
            Accept
          </Button>
        </div>
      ),
    },
  ];
}

function quarantineColumns(
  onReturn: ((held: HeldLot) => void) | null,
  onDestroy: (held: HeldLot) => void,
): Column<HeldLot>[] {
  return [
    {
      id: "lot",
      header: "Medicine",
      primary: true,
      sortValue: ({ lot }) => lot.name,
      cell: ({ lot }) => <LotCell lot={lot} />,
    },
    {
      id: "units",
      header: "Quarantined",
      align: "right",
      sortValue: ({ stock }) => toUnits(stock.quarantine),
      cell: ({ stock }) => formatQuantity(stock.quarantine),
    },
    { id: "status", header: "Lot status", cell: ({ lot }) => <LotStatus lot={lot} /> },
    {
      id: "disposition",
      header: <span className="sr-only">Disposition</span>,
      align: "right",
      cell: (held) => (
        <div className="flex justify-end gap-2">
          {onReturn && (
            <Button
              size="sm"
              variant="secondary"
              leadingIcon={<Undo2 aria-hidden />}
              onClick={() => onReturn(held)}
            >
              Return
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            leadingIcon={<PackageX aria-hidden />}
            onClick={() => onDestroy(held)}
          >
            Destroy
          </Button>
        </div>
      ),
    },
  ];
}

export default function ReturnsSection() {
  const section = useConsoleSection();
  const { data: workspace, isPending } = useWorkspace();
  const [decision, setDecision] = useState<Decision | null>(null);
  const [returning, setReturning] = useState<{ lotId?: string } | null>(null);
  const [destroying, setDestroying] = useState<LossPreset | null>(null);
  const [tab, setTab] = useState<string | null>(null);

  const orgId = workspace?.user.orgId;
  const role = workspace?.user.role;
  const returns = useMemo(
    () => workspace?.shipments.filter((s) => s.kind === "return") ?? [],
    [workspace],
  );
  const inbound = returns.filter((s) => s.toOrgId === orgId);
  const waiting = inbound.filter((s) => s.status === "pending");
  const decided = inbound.filter((s) => s.status !== "pending");
  const dispatched = returns.filter((s) => s.fromOrgId === orgId);
  const quarantined = workspace
    ? heldLots(workspace, ({ stock }) => toUnits(stock.quarantine) > 0n)
    : [];

  const recipients = !workspace
    ? []
    : role === "pharmacy"
      ? stockRecipients(workspace, "distributor", "manufacturer")
      : stockRecipients(workspace, "manufacturer");
  const canDispatch = role !== "manufacturer" && recipients.length > 0;
  const lots = workspace ? returnableLots(workspace) : [];

  const waitingTable = useMemo(
    () => (workspace ? waitingColumns(workspace, setDecision) : []),
    [workspace],
  );
  const quarantineTable = useMemo(
    () =>
      quarantineColumns(
        canDispatch ? (held) => setReturning({ lotId: held.lot.id }) : null,
        (held) => setDestroying({ lotId: held.lot.id, bucket: "quarantine", kind: "Destruction" }),
      ),
    [canDispatch],
  );

  const dispatch = canDispatch ? (
    <Button
      leadingIcon={<Undo2 aria-hidden />}
      disabled={!lots.length}
      onClick={() => setReturning({})}
    >
      Return stock
    </Button>
  ) : undefined;

  const active = tab ?? (waiting.length ? "inbox" : quarantined.length ? "quarantine" : "inbox");

  return (
    <>
      <PageHeader title={section?.title} description={section?.description} actions={dispatch} />
      <Tabs value={active} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="inbox" count={waiting.length}>
            To decide
          </TabsTrigger>
          <TabsTrigger value="quarantine" count={quarantined.length}>
            Quarantine
          </TabsTrigger>
          <TabsTrigger value="dispatched" count={dispatched.length}>
            Sent back
          </TabsTrigger>
        </TabsList>
        <TabsContent value="inbox">
          <DataTable
            caption="Returns waiting for your decision"
            columns={
              waitingTable.length ? waitingTable : [{ id: "x", header: "", cell: () => null }]
            }
            rows={waiting}
            rowKey={(s) => s.id}
            loading={isPending}
            skeletonRows={2}
            empty={
              <EmptyState
                icon={<Undo2 aria-hidden />}
                title="No returns to decide"
                description="When a customer sends stock back, you decide here. Accepted returns go to quarantine. Rejected returns go back to the sender."
              />
            }
          />
          {decided.length > 0 && (
            <Section title="Decided" className="mt-8">
              <ShipmentList
                workspace={workspace}
                shipments={decided}
                loading={false}
                counterparty="from"
                caption="Decided returns"
                empty={null}
                extraColumns={[reasonColumn]}
              />
            </Section>
          )}
        </TabsContent>
        <TabsContent value="quarantine">
          <DataTable
            caption="Quarantined stock"
            columns={quarantineTable}
            rows={quarantined}
            rowKey={({ lot }) => lot.id}
            loading={isPending}
            skeletonRows={2}
            empty={
              <EmptyState
                icon={<ShieldCheck aria-hidden />}
                title="Nothing in quarantine"
                description="Accepted returns and recalled stock wait here for a documented disposition: send them back, or destroy them."
              />
            }
          />
        </TabsContent>
        <TabsContent value="dispatched">
          <ShipmentList
            workspace={workspace}
            shipments={dispatched}
            loading={isPending}
            counterparty="to"
            caption="Returns you sent"
            extraColumns={[reasonColumn, outcomeColumn]}
            empty={
              <EmptyState
                icon={<Undo2 aria-hidden />}
                title="Nothing sent back"
                description={
                  canDispatch
                    ? "Return damaged, recalled or expired stock to your supplier. If they reject it, the units come back to you."
                    : "Your organization is the end of the return path, so it receives returns but doesn’t send them."
                }
                action={dispatch}
              />
            }
          />
        </TabsContent>
      </Tabs>
      <DecisionDialog decision={decision} workspace={workspace} onClose={() => setDecision(null)} />
      <ShipmentSheet
        key={returning?.lotId ?? "new"}
        open={Boolean(returning)}
        onOpenChange={(open) => !open && setReturning(null)}
        kind="return"
        title="Return stock"
        description="Sends units back to a supplier for acceptance into quarantine."
        submitLabel="Dispatch return"
        recipientLabel="Return to"
        recipients={recipients}
        lots={lots}
        defaultLotId={returning?.lotId}
      />
      <RecordLossSheet
        key={destroying?.lotId ?? "none"}
        open={Boolean(destroying)}
        onOpenChange={(open) => !open && setDestroying(null)}
        lots={lots}
        preset={destroying ?? undefined}
      />
    </>
  );
}
