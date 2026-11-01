import { useMemo, useState, type ReactNode } from "react";
import { DataTable, Tabs, TabsList, TabsTrigger, type Column } from "@/design";
import type { Shipment, Workspace } from "@/lib/api/types";
import { formatDate, formatQuantity } from "@/lib/format";
import { lotById, orgName } from "@/lib/console/supply";
import { LotCell } from "./LotCell";
import { ShipmentDetail, ShipmentStatus } from "./ShipmentDetail";

export type ShipmentFilter = "all" | Shipment["status"];

const filters: { id: ShipmentFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "pending", label: "In transit" },
  { id: "accepted", label: "Accepted" },
  { id: "rejected", label: "Rejected" },
];

/** Shows the leg's two ends: sent always happened, the recipient's end carries the decision. */
function Leg({ shipment }: { shipment: Shipment }) {
  const end =
    shipment.status === "accepted"
      ? "bg-success"
      : shipment.status === "rejected"
        ? "bg-danger"
        : "border-[1.5px] border-warning bg-surface";
  const line =
    shipment.status === "pending"
      ? "border-t-2 border-dashed border-warning"
      : shipment.status === "rejected"
        ? "border-t-2 border-dashed border-danger"
        : "border-t-2 border-success";
  return (
    <span className="flex items-center" aria-hidden>
      <span className="size-2 rounded-full bg-accent" />
      <span className={`w-6 ${line}`} />
      <span className={`size-2 rounded-full ${end}`} />
    </span>
  );
}

export function shipmentColumns(
  workspace: Workspace,
  counterparty: "to" | "from",
  extra: Column<Shipment>[] = [],
): Column<Shipment>[] {
  const other = (shipment: Shipment) =>
    orgName(workspace, counterparty === "to" ? shipment.toOrgId : shipment.fromOrgId);
  return [
    {
      id: "lot",
      header: "Medicine",
      primary: true,
      sortValue: (s) => lotById(workspace, s.lotId)?.name ?? "",
      cell: (s) => <LotCell lot={lotById(workspace, s.lotId)} />,
    },
    {
      id: "party",
      header: counterparty === "to" ? "Recipient" : "Sender",
      sortValue: other,
      cell: other,
    },
    {
      id: "units",
      header: "Units",
      align: "right",
      sortValue: (s) => BigInt(s.quantity),
      cell: (s) => formatQuantity(s.quantity),
    },
    {
      id: "sent",
      header: "Sent",
      sortValue: (s) => s.createdAt,
      cell: (s) => <span className="whitespace-nowrap">{formatDate(s.createdAt)}</span>,
    },
    {
      id: "status",
      header: "Leg status",
      sortValue: (s) => s.status,
      cell: (s) => (
        <span className="inline-flex items-center gap-2">
          <Leg shipment={s} />
          <ShipmentStatus shipment={s} />
        </span>
      ),
    },
    ...extra,
  ];
}

export interface ShipmentListProps {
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
  const [selected, setSelected] = useState<string | null>(null);
  const count = (id: ShipmentFilter) =>
    id === "all" ? shipments.length : shipments.filter((s) => s.status === id).length;
  // The list can change under the filter, for example when the last in-transit shipment resolves.
  const active = count(filter) > 0 ? filter : "all";
  const rows = useMemo(
    () => shipments.filter((s) => active === "all" || s.status === active),
    [shipments, active],
  );
  const columns = useMemo(
    () => (workspace ? shipmentColumns(workspace, counterparty, extraColumns) : []),
    [workspace, counterparty, extraColumns],
  );

  return (
    <>
      {shipments.length > 0 && (
        <Tabs
          value={active}
          onValueChange={(value) => setFilter(value as ShipmentFilter)}
          className="mb-3"
        >
          <TabsList>
            {filters
              .filter(({ id }) => id === "all" || count(id) > 0)
              .map(({ id, label }) => (
                <TabsTrigger key={id} value={id} count={count(id)}>
                  {label}
                </TabsTrigger>
              ))}
          </TabsList>
        </Tabs>
      )}
      <DataTable
        caption={caption}
        columns={columns.length ? columns : [{ id: "loading", header: "", cell: () => null }]}
        rows={rows}
        rowKey={(s) => s.id}
        loading={loading}
        initialSort={{ id: "sent", direction: "desc" }}
        onRowClick={(s) => setSelected(s.id)}
        empty={empty}
      />
      {workspace && (
        <ShipmentDetail
          workspace={workspace}
          shipment={shipments.find((s) => s.id === selected) ?? null}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  );
}
