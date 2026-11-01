import { ArrowDownToLine, ArrowUpFromLine, Send } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { Button, EmptyState, PageHeader, buttonClasses } from "@/design";
import { useConsoleSection } from "@/app/console/useConsoleSection";
import { useWorkspace } from "@/lib/api/queries";
import { shippableLots, stockRecipients } from "@/lib/console/supply";
import { ShipmentList } from "../supply/ShipmentList";
import { ShipmentSheet } from "../supply/ShipmentSheet";

export default function OutgoingSection() {
  const section = useConsoleSection();
  const { data: workspace, isPending } = useWorkspace();
  const [creating, setCreating] = useState(false);
  const lots = workspace ? shippableLots(workspace) : [];
  const recipients = workspace ? stockRecipients(workspace, "pharmacy") : [];
  const outgoing =
    workspace?.shipments.filter(
      (s) => s.fromOrgId === workspace.user.orgId && s.kind === "shipment",
    ) ?? [];

  const forward = (
    <Button
      leadingIcon={<Send aria-hidden />}
      disabled={!lots.length}
      onClick={() => setCreating(true)}
    >
      Forward stock
    </Button>
  );

  return (
    <>
      <PageHeader title={section?.title} description={section?.description} actions={forward} />
      <ShipmentList
        workspace={workspace}
        shipments={outgoing}
        loading={isPending}
        counterparty="to"
        caption="Outgoing shipments"
        empty={
          lots.length ? (
            <EmptyState
              icon={<ArrowUpFromLine aria-hidden />}
              title="No outgoing stock yet"
              description="Forward accepted stock to an approved pharmacy. It stays in transit until the pharmacy accepts it."
              action={forward}
            />
          ) : (
            <EmptyState
              icon={<ArrowDownToLine aria-hidden />}
              title="No stock to forward"
              description="You can only forward units you have accepted. Check for shipments waiting on you."
              action={
                <Link to="/console/incoming" className={buttonClasses("primary")}>
                  Open incoming
                </Link>
              }
            />
          )
        }
      />
      <ShipmentSheet
        open={creating}
        onOpenChange={setCreating}
        kind="shipment"
        title="Forward stock"
        description="Moves accepted units into transit to a pharmacy."
        submitLabel="Commit shipment"
        recipientLabel="Pharmacy"
        recipients={recipients}
        lots={lots}
      />
    </>
  );
}
