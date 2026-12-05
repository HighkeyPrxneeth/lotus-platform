/**
 * The shipment table shared by the supply screens (shipments, outgoing, incoming, returns), with
 * status filter tabs. Selecting a row opens the full custody record.
 */
import { useMemo, useState, type ReactNode } from "react";
import { DataTable, Tabs, TabsList, TabsTrigger, type Column } from "@/design";
import type { Shipment, Workspace } from "@/lib/api/types";
import { formatDate, formatQuantity } from "@/lib/format";
import { lotById, orgName } from "@/lib/console/supply";
import { LotCell } from "./LotCell";
import { ShipmentDetail, ShipmentStatus } from "./ShipmentDetail";

type ShipmentFilter = "all" | Shipment["status"];

/** The filter tabs, in order. Tabs with no shipments are hidden, except "All". */
const filters: { id: ShipmentFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "pending", label: "In transit" },
  { id: "accepted", label: "Accepted" },
  { id: "rejected", label: "Rejected" },
];

/** The recipient's end: filled green or red once decided, a hollow amber ring while in transit. */
function legEndClasses(status: Shipment["status"]) {
  if (status === "accepted") return "bg-success";
  if (status === "rejected") return "bg-danger";
  return "border-[1.5px] border-warning bg-surface";
}

/** The line between the ends: dashed while in transit or rejected, solid once accepted. */
function legLineClasses(status: Shipment["status"]) {
  if (status === "pending") return "border-t-2 border-dashed border-warning";
  if (status === "rejected") return "border-t-2 border-dashed border-danger";
  return "border-t-2 border-success";
}

/** Shows the leg's two ends: sent always happened, the recipient's end carries the decision. */
function Leg({ shipment }: { shipment: Shipment }) {
  const end = legEndClasses(shipment.status);
  const line = legLineClasses(shipment.status);
  return (
    <span className="flex items-center" aria-hidden>
      <span className="size-2 rounded-full bg-accent" />
      <span className={`w-6 ${line}`} />
      <span className={`size-2 rounded-full ${end}`} />
    </span>
  );
}

/**
 * The standard shipment columns. `counterparty` says which side to name: "to" shows the recipient
 * (for shipments this organization sent), "from" the sender. `extra` columns go on the end.
 */
export function shipmentColumns(
  workspace: Workspace,
  counterparty: "to" | "from",
  extra: Column<Shipment>[] = [],
): Column<Shipment>[] {
  const counterpartyName = (shipment: Shipment) =>
    orgName(workspace, counterparty === "to" ? shipment.toOrgId : shipment.fromOrgId);
  return [
    {
      id: "lot",
      header: "Medicine",
      primary: true,
      sortValue: (shipment) => lotById(workspace, shipment.lotId)?.name ?? "",
      cell: (shipment) => <LotCell lot={lotById(workspace, shipment.lotId)} />,
    },
    {
      id: "party",
      header: counterparty === "to" ? "Recipient" : "Sender",
      sortValue: counterpartyName,
      cell: counterpartyName,
    },
    {
      id: "units",
      header: "Units",
      align: "right",
      sortValue: (shipment) => BigInt(shipment.quantity),
      cell: (shipment) => formatQuantity(shipment.quantity),
    },
    {
      id: "sent",
      header: "Sent",
      sortValue: (shipment) => shipment.createdAt,
      cell: (shipment) => (
        <span className="whitespace-nowrap">{formatDate(shipment.createdAt)}</span>
      ),
    },
    {
      id: "status",
      header: "Leg status",
      sortValue: (shipment) => shipment.status,
      cell: (shipment) => (
        <span className="inline-flex items-center gap-2">
          <Leg shipment={shipment} />
          <ShipmentStatus shipment={shipment} />
        </span>
      ),
    },
    ...extra,
  ];
}

interface ShipmentListProps {
  workspace: Workspace | undefined;
  shipments: Shipment[];
  loading: boolean;
  counterparty: "to" | "from";
  caption: string;
  empty: ReactNode;
  extraColumns?: Column<Shipment>[];
}

/** A filterable shipment table whose rows open the full custody record. */
export function ShipmentList({
  workspace,
  shipments,
  loading,
  counterparty,
  caption,
  empty,
  extraColumns,
}: ShipmentListProps) {
  const [filter, setFilter] = useState<ShipmentFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const countFor = (id: ShipmentFilter) =>
    id === "all" ? shipments.length : shipments.filter((shipment) => shipment.status === id).length;
  // The list can change under the filter, for example when the last in-transit shipment resolves.
  const activeFilter = countFor(filter) > 0 ? filter : "all";
  const shownShipments = useMemo(
    () =>
      shipments.filter((shipment) => activeFilter === "all" || shipment.status === activeFilter),
    [shipments, activeFilter],
  );
  const columns = useMemo(
    () => (workspace ? shipmentColumns(workspace, counterparty, extraColumns) : []),
    [workspace, counterparty, extraColumns],
  );

  return (
    <>
      {shipments.length > 0 && (
        <Tabs
          value={activeFilter}
          onValueChange={(value) => setFilter(value as ShipmentFilter)}
          className="mb-3"
        >
          <TabsList>
            {filters
              .filter(({ id }) => id === "all" || countFor(id) > 0)
              .map(({ id, label }) => (
                <TabsTrigger key={id} value={id} count={countFor(id)}>
                  {label}
                </TabsTrigger>
              ))}
          </TabsList>
        </Tabs>
      )}
      <DataTable
        caption={caption}
        // The table needs at least one column, even while the workspace is still loading.
        columns={columns.length ? columns : [{ id: "loading", header: "", cell: () => null }]}
        rows={shownShipments}
        rowKey={(shipment) => shipment.id}
        loading={loading}
        initialSort={{ id: "sent", direction: "desc" }}
        onRowClick={(shipment) => setSelectedId(shipment.id)}
        empty={empty}
      />
      {workspace && (
        <ShipmentDetail
          workspace={workspace}
          shipment={shipments.find((shipment) => shipment.id === selectedId) ?? null}
          onClose={() => setSelectedId(null)}
        />
      )}
    </>
  );
}
