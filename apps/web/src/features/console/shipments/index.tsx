import { Truck, Package } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { Button, EmptyState, PageHeader, buttonClasses } from "@/design";
import { useConsoleSection } from "@/app/console/useConsoleSection";
import { useWorkspace } from "@/lib/api/queries";
import { shippableLots, stockRecipients } from "@/lib/console/supply";
import { ShipmentList } from "../supply/ShipmentList";
import { ShipmentSheet } from "../supply/ShipmentSheet";

export default function ShipmentsSection() {
  const section = useConsoleSection();
  const { data: workspace, isPending } = useWorkspace();
  const [creating, setCreating] = useState(false);
  const lots = workspace ? shippableLots(workspace) : [];
  const recipients = workspace ? stockRecipients(workspace, "distributor") : [];
  const outgoing =
    workspace?.shipments.filter(
      (s) => s.fromOrgId === workspace.user.orgId && s.kind === "shipment",
    ) ?? [];

  const create = (
    <Button
      leadingIcon={<Truck aria-hidden />}
      disabled={!lots.length}
      onClick={() => setCreating(true)}
    >
      New shipment
    </Button>
  );

  return (
    <>
      <PageHeader title={section?.title} description={section?.description} actions={create} />
      <ShipmentList
        workspace={workspace}
        shipments={outgoing}
        loading={isPending}
        counterparty="to"
        caption="Outbound shipments"
        empty={
          lots.length ? (
            <EmptyState
              icon={<Truck aria-hidden />}
              title="No shipments yet"
              description="Send available stock to an approved distributor. It stays in transit until they accept it."
              action={create}
            />
          ) : (
            <EmptyState
              icon={<Package aria-hidden />}
              title="Nothing to ship yet"
              description="Shipments draw from available stock, so register a lot first."
              action={
                <Link to="/console/lots" className={buttonClasses("primary")}>
                  Go to lots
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
        title="New shipment"
        description="Moves units from available stock into transit."
        submitLabel="Commit shipment"
        recipientLabel="Distributor"
        recipients={recipients}
        lots={lots}
      />
    </>
  );
}
