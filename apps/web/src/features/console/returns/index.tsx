/**
 * "Returns & quarantine" for manufacturers, distributors and pharmacies. Returns sent to this
 * organization wait for a decision (accepted ones go to quarantine); quarantined stock waits for a
 * documented disposition (send it back up the chain, or destroy it); and returns this
 * organization sent are listed with the recipient's answer.
 */
import { Check, PackageX, ShieldCheck, Undo2, X } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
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
import {
  heldLots,
  returnableLots,
  stockRecipients,
  toUnits,
  type HeldLot,
} from "@/lib/console/supply";
import { DecisionDialog, type Decision } from "../supply/DecisionDialog";
import { LotCell, LotStatus } from "../supply/LotCell";
import { ShipmentList, shipmentColumns } from "../supply/ShipmentList";
import { ShipmentSheet } from "../supply/ShipmentSheet";
import { RecordLossSheet, type LossPreset } from "../losses/RecordLossSheet";

/** The sender's reason for the return. */
const reasonColumn: Column<Shipment> = {
  id: "reason",
  header: "Reason",
  cell: (shipment) => (
    <span className="line-clamp-2 min-w-32 text-fg-muted">{shipment.reason || "None"}</span>
  ),
};

/** The note the recipient left when accepting or rejecting the return. */
const outcomeColumn: Column<Shipment> = {
  id: "outcome",
  header: "Recipient’s note",
  hideOnMobile: true,
  cell: (shipment) =>
    shipment.resolution ? (
      <span className="line-clamp-2 min-w-32 text-fg-muted">{shipment.resolution}</span>
    ) : (
      ""
    ),
};

/**
 * Who this organization sends returns to: a pharmacy to a distributor or manufacturer, others to a
 * manufacturer.
 */
function returnRecipients(workspace: Workspace | undefined) {
  if (!workspace) return [];
  if (workspace.user.role === "pharmacy")
    return stockRecipients(workspace, "distributor", "manufacturer");
  return stockRecipients(workspace, "manufacturer");
}

/** Until the user picks a tab, open the one with work in it: decisions first, then quarantine. */
function startingTab(waitingCount: number, quarantinedCount: number) {
  if (waitingCount) return "inbox";
  if (quarantinedCount) return "quarantine";
  return "inbox";
}

/**
 * The "To decide" table: the shipment columns (without status), the reason, and the decision
 * buttons.
 */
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

/** The quarantine table. `onReturn` is null when this organization can't send returns. */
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
  // The return sheet: null when closed; lotId preselects a lot when opened from quarantine.
  const [returning, setReturning] = useState<{ lotId?: string } | null>(null);
  const [destroying, setDestroying] = useState<LossPreset | null>(null);
  // The tab the user picked; null until they pick one.
  const [tab, setTab] = useState<string | null>(null);

  const orgId = workspace?.user.orgId;
  const role = workspace?.user.role;
  const returns = useMemo(
    () => workspace?.shipments.filter((shipment) => shipment.kind === "return") ?? [],
    [workspace],
  );
  const inboundReturns = returns.filter((shipment) => shipment.toOrgId === orgId);
  const waitingReturns = inboundReturns.filter((shipment) => shipment.status === "pending");
  const decidedReturns = inboundReturns.filter((shipment) => shipment.status !== "pending");
  const sentReturns = returns.filter((shipment) => shipment.fromOrgId === orgId);
  const quarantinedLots = workspace
    ? heldLots(workspace, ({ stock }) => toUnits(stock.quarantine) > 0n)
    : [];

  const recipients = returnRecipients(workspace);
  // The manufacturer is the end of the return path, so it only receives returns.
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

  const returnButton = canDispatch ? (
    <Button
      leadingIcon={<Undo2 aria-hidden />}
      disabled={!lots.length}
      onClick={() => setReturning({})}
    >
      Return stock
    </Button>
  ) : undefined;

  const activeTab = tab ?? startingTab(waitingReturns.length, quarantinedLots.length);

  return (
    <>
      <PageHeader
        title={section?.title}
        description={section?.description}
        actions={returnButton}
      />
      <Tabs value={activeTab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="inbox" count={waitingReturns.length}>
            To decide
          </TabsTrigger>
          <TabsTrigger value="quarantine" count={quarantinedLots.length}>
            Quarantine
          </TabsTrigger>
          <TabsTrigger value="dispatched" count={sentReturns.length}>
            Sent back
          </TabsTrigger>
        </TabsList>
        <TabsContent value="inbox">
          <ReturnsInbox
            workspace={workspace}
            columns={waitingTable}
            waitingReturns={waitingReturns}
            decidedReturns={decidedReturns}
            loading={isPending}
          />
        </TabsContent>
        <TabsContent value="quarantine">
          <DataTable
            caption="Quarantined stock"
            columns={quarantineTable}
            rows={quarantinedLots}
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
          <SentReturns
            workspace={workspace}
            sentReturns={sentReturns}
            loading={isPending}
            canDispatch={canDispatch}
            returnButton={returnButton}
          />
        </TabsContent>
      </Tabs>
      <DecisionDialog decision={decision} workspace={workspace} onClose={() => setDecision(null)} />
      {/* Keyed by lot, so opening it for another lot starts a fresh form. */}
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

/** The "To decide" tab: returns waiting for a decision, then the ones already decided. */
function ReturnsInbox({
  workspace,
  columns,
  waitingReturns,
  decidedReturns,
  loading,
}: {
  workspace: Workspace | undefined;
  columns: Column<Shipment>[];
  waitingReturns: Shipment[];
  decidedReturns: Shipment[];
  loading: boolean;
}) {
  return (
    <>
      <DataTable
        caption="Returns waiting for your decision"
        // The table needs at least one column, even while the workspace is still loading.
        columns={columns.length ? columns : [{ id: "x", header: "", cell: () => null }]}
        rows={waitingReturns}
        rowKey={(shipment) => shipment.id}
        loading={loading}
        skeletonRows={2}
        empty={
          <EmptyState
            icon={<Undo2 aria-hidden />}
            title="No returns to decide"
            description="When a customer sends stock back, you decide here. Accepted returns go to quarantine. Rejected returns go back to the sender."
          />
        }
      />
      {decidedReturns.length > 0 && (
        <Section title="Decided" className="mt-8">
          <ShipmentList
            workspace={workspace}
            shipments={decidedReturns}
            loading={false}
            counterparty="from"
            caption="Decided returns"
            empty={null}
            extraColumns={[reasonColumn]}
          />
        </Section>
      )}
    </>
  );
}

/** The "Sent back" tab: returns this organization sent, with the recipient's note. */
function SentReturns({
  workspace,
  sentReturns,
  loading,
  canDispatch,
  returnButton,
}: {
  workspace: Workspace | undefined;
  sentReturns: Shipment[];
  loading: boolean;
  canDispatch: boolean;
  returnButton: ReactNode;
}) {
  return (
    <ShipmentList
      workspace={workspace}
      shipments={sentReturns}
      loading={loading}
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
          action={returnButton}
        />
      }
    />
  );
}
