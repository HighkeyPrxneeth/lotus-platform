/**
 * "Incoming stock" for distributors and pharmacies: shipments sent to this organization wait here
 * until someone accepts or rejects them, because custody (who is responsible for the units) only
 * changes hands on acceptance. Decided shipments stay listed below.
 */
import { ArrowDownToLine, Check, Inbox, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Button, Callout, DataTable, EmptyState, PageHeader, Section, type Column } from "@/design";
import { useConsoleSection } from "@/app/console/useConsoleSection";
import { useWorkspace } from "@/lib/api/queries";
import type { Shipment, Workspace } from "@/lib/api/types";
import { formatQuantity } from "@/lib/format";
import { lotById, lotState } from "@/lib/console/supply";
import { DecisionDialog, type Decision } from "../supply/DecisionDialog";
import { ShipmentList, shipmentColumns } from "../supply/ShipmentList";

/** The shared shipment columns (without status, since all are pending) plus Accept and Reject. */
function waitingColumns(
  workspace: Workspace,
  decide: (decision: Decision) => void,
): Column<Shipment>[] {
  const base = shipmentColumns(workspace, "from").filter((column) => column.id !== "status");
  return [
    ...base,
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
            aria-label={`Reject ${formatQuantity(shipment.quantity)} units`}
            onClick={() => decide({ shipment, action: "reject" })}
          >
            Reject
          </Button>
          <Button
            size="sm"
            leadingIcon={<Check aria-hidden />}
            aria-label={`Accept ${formatQuantity(shipment.quantity)} units`}
            onClick={() => decide({ shipment, action: "accept" })}
          >
            Accept
          </Button>
        </div>
      ),
    },
  ];
}

export default function IncomingSection() {
  const section = useConsoleSection();
  const { data: workspace, isPending } = useWorkspace();
  const [decision, setDecision] = useState<Decision | null>(null);

  const inbound = useMemo(
    () =>
      workspace?.shipments.filter(
        (shipment) => shipment.toOrgId === workspace.user.orgId && shipment.kind === "shipment",
      ) ?? [],
    [workspace],
  );
  const waiting = inbound.filter((shipment) => shipment.status === "pending");
  const resolved = inbound.filter((shipment) => shipment.status !== "pending");
  const columns = useMemo(
    () => (workspace ? waitingColumns(workspace, setDecision) : []),
    [workspace],
  );
  // Waiting shipments of a recalled or expired lot. Accepting one sends it to quarantine (held
  // aside: it can't be sold or shipped on, only returned or written off).
  const unsafeWaitingCount =
    workspace &&
    waiting.filter((shipment) => {
      const lot = lotById(workspace, shipment.lotId);
      return lot && lotState(lot) !== "active";
    }).length;

  return (
    <>
      <PageHeader title={section?.title} description={section?.description} />
      {Boolean(unsafeWaitingCount) && (
        <Callout tone="warning" title="Recalled or expired stock is on its way" className="mb-4">
          Accepting it puts the units straight into quarantine, where they can only be returned or
          written off. You can also reject it.
        </Callout>
      )}
      <Section
        title="Waiting for your decision"
        description="Accepted units join your stock. Rejected units go back to the sender."
      >
        <DataTable
          caption="Shipments waiting for a decision"
          // The table needs at least one column, even while the workspace is still loading.
          columns={columns.length ? columns : [{ id: "x", header: "", cell: () => null }]}
          rows={waiting}
          rowKey={(shipment) => shipment.id}
          loading={isPending}
          skeletonRows={2}
          initialSort={{ id: "sent", direction: "asc" }}
          empty={
            <EmptyState
              icon={<ArrowDownToLine aria-hidden />}
              title="Nothing waiting"
              description="When a supplier ships to you, it appears here. Nothing joins your stock until you accept it."
            />
          }
        />
      </Section>
      <Section title="Decided" description="Accepted and rejected shipments stay on record.">
        <ShipmentList
          workspace={workspace}
          shipments={resolved}
          loading={isPending}
          counterparty="from"
          caption="Decided shipments"
          empty={
            <EmptyState
              icon={<Inbox aria-hidden />}
              title="No decisions yet"
              description="Each shipment you accept or reject is listed here with its reason."
            />
          }
        />
      </Section>
      <DecisionDialog decision={decision} workspace={workspace} onClose={() => setDecision(null)} />
    </>
  );
}
