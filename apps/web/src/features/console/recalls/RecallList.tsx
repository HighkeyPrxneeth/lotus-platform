import { Bell, MessageSquareWarning, ShieldAlert, ShieldPlus, Siren } from "lucide-react";
import { useMemo } from "react";
import { Link } from "react-router";
import {
  Badge,
  Button,
  Callout,
  DataTable,
  EmptyState,
  PageHeader,
  Stat,
  type Column,
  type Tone,
} from "@/design";
import type { Recall, Workspace } from "@/lib/api/types";
import { formatDate, formatQuantity } from "@/lib/format";
import { useRecallProvenance } from "@/lib/console/recall-sources";
import type { Provenance, ProvenanceKind } from "@/lib/console/recall-records";
import { RecallClassBadge } from "../shared/RecallClassBadge";

export const provenanceTones: Record<ProvenanceKind, Tone> = {
  signal: "warning",
  imported: "info",
  manual: "neutral",
};

function columnsFor(workspace: Workspace, provenance: Map<string, Provenance>): Column<Recall>[] {
  const lot = (recall: Recall) => workspace.lots.find((l) => l.id === recall.lotId);
  return [
    {
      id: "medicine",
      header: "Medicine and lot",
      primary: true,
      sortValue: (r) => lot(r)?.name ?? "",
      cell: (r) => (
        <div className="min-w-0">
          <Link
            to={`/console/recalls?id=${encodeURIComponent(r.id)}`}
            onClick={(event) => event.stopPropagation()}
            className="block truncate font-medium text-fg hover:underline"
          >
            {lot(r)?.name ?? "Recalled lot"}
          </Link>
          <div className="truncate text-sm font-normal text-fg-subtle">
            Lot {lot(r)?.lotNumber ?? "unknown"}
          </div>
        </div>
      ),
    },
    {
      id: "class",
      header: "Class",
      sortValue: (r) => r.classification,
      cell: (r) => <RecallClassBadge classification={r.classification} />,
    },
    {
      id: "issued",
      header: "Issued",
      sortValue: (r) => r.issuedAt,
      cell: (r) => formatDate(r.issuedAt),
    },
    {
      id: "records",
      header: "Dispense records",
      align: "right",
      sortValue: (r) => r.cutoffRecords,
      cell: (r) => formatQuantity(r.cutoffRecords),
    },
    {
      id: "acks",
      header: "Acknowledgements",
      align: "right",
      sortValue: (r) => r.acks,
      cell: (r) => formatQuantity(r.acks),
    },
    {
      id: "source",
      header: "Source",
      cell: (r) => {
        const source = provenance.get(r.id);
        return source ? <Badge tone={provenanceTones[source.kind]}>{source.label}</Badge> : null;
      },
    },
  ];
}

export function RecallList({
  workspace,
  loading,
  onOpen,
  onIssue,
}: {
  workspace: Workspace | undefined;
  loading: boolean;
  onOpen: (id: string) => void;
  onIssue: () => void;
}) {
  const recalls = useMemo(() => workspace?.recalls ?? [], [workspace]);
  const provenance = useRecallProvenance(recalls);
  const columns = useMemo(
    () => (workspace ? columnsFor(workspace, provenance) : []),
    [workspace, provenance],
  );
  const classOne = recalls.filter((r) => r.classification === 1).length;
  const acks = recalls.reduce((total, r) => total + r.acks, 0);
  const reports = recalls.reduce(
    (total, r) => total + (workspace?.lots.find((l) => l.id === r.lotId)?.reportCount ?? 0),
    0,
  );

  return (
    <>
      <PageHeader
        title="Recalls"
        description="An issued recall blocks further dispensing of the lot, and patient apps find out privately on their own device."
        actions={
          <Button onClick={onIssue} leadingIcon={<ShieldPlus aria-hidden />}>
            Issue a recall
          </Button>
        }
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Recalled lots"
          value={recalls.length}
          hint="Blocked from dispensing"
          icon={<ShieldAlert aria-hidden />}
          loading={loading}
        />
        <Stat
          label="Class I"
          value={classOne}
          hint="Serious risk to health"
          icon={<Siren aria-hidden />}
          tone={classOne ? "danger" : "default"}
          loading={loading}
        />
        <Stat
          label="Acknowledgements"
          value={acks}
          hint="Anonymous proofs received"
          icon={<Bell aria-hidden />}
          loading={loading}
        />
        <Stat
          label="Safety reports"
          value={reports}
          hint="On recalled lots"
          icon={<MessageSquareWarning aria-hidden />}
          loading={loading}
        />
      </div>
      <div className="mt-4">
        <DataTable
          caption="Issued recalls"
          columns={columns}
          rows={recalls}
          rowKey={(recall) => recall.id}
          loading={loading}
          onRowClick={(recall) => onOpen(recall.id)}
          initialSort={{ id: "issued", direction: "desc" }}
          empty={
            <EmptyState
              icon={<ShieldAlert aria-hidden />}
              title="No recalls on the ledger"
              description="A recall targets one exact lot and can’t be undone. Start from an official notice in Recall sources, a safety signal in Investigations, or your own decision."
              action={
                <>
                  <Button variant="secondary" onClick={onIssue}>
                    Issue a recall
                  </Button>
                  <Button asChild variant="ghost">
                    <Link to="/console/imports">Open recall sources</Link>
                  </Button>
                </>
              }
            />
          }
        />
      </div>
      {recalls.length > 0 && (
        <Callout tone="neutral" className="mt-4">
          Acknowledgements are counts of anonymous proofs, not a share of patients reached. Dispense
          records count events, not people, so LOTUS shows no response rate.
        </Callout>
      )}
    </>
  );
}
