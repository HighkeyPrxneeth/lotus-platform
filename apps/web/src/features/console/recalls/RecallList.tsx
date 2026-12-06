// The list view of the "Recalls" screen: counts across the top and a table of issued recalls,
// each with where it came from. Selecting a row opens the recall's detail page.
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

/** The badge color for each kind of recall source. */
export const provenanceTones: Record<ProvenanceKind, Tone> = {
  signal: "warning",
  imported: "info",
  manual: "neutral",
};

function recallColumns(
  workspace: Workspace,
  provenanceById: Map<string, Provenance>,
): Column<Recall>[] {
  const lotOf = (recall: Recall) => workspace.lots.find((lot) => lot.id === recall.lotId);
  return [
    {
      id: "medicine",
      header: "Medicine and lot",
      primary: true,
      sortValue: (recall) => lotOf(recall)?.name ?? "",
      cell: (recall) => (
        <div className="min-w-0">
          {/* A real link too, so it can be opened in a new tab. stopPropagation keeps the row's
              own click from firing as well. */}
          <Link
            to={`/console/recalls?id=${encodeURIComponent(recall.id)}`}
            onClick={(event) => event.stopPropagation()}
            className="block truncate font-medium text-fg hover:underline"
          >
            {lotOf(recall)?.name ?? "Recalled lot"}
          </Link>
          <div className="truncate text-sm font-normal text-fg-subtle">
            Lot {lotOf(recall)?.lotNumber ?? "unknown"}
          </div>
        </div>
      ),
    },
    {
      id: "class",
      header: "Class",
      sortValue: (recall) => recall.classification,
      cell: (recall) => <RecallClassBadge classification={recall.classification} />,
    },
    {
      id: "issued",
      header: "Issued",
      sortValue: (recall) => recall.issuedAt,
      cell: (recall) => formatDate(recall.issuedAt),
    },
    {
      id: "records",
      header: "Dispense records",
      align: "right",
      // Dispense records frozen when the recall was issued.
      sortValue: (recall) => recall.cutoffRecords,
      cell: (recall) => formatQuantity(recall.cutoffRecords),
    },
    {
      id: "acks",
      header: "Acknowledgements",
      align: "right",
      sortValue: (recall) => recall.acks,
      cell: (recall) => formatQuantity(recall.acks),
    },
    {
      id: "source",
      header: "Source",
      cell: (recall) => {
        const source = provenanceById.get(recall.id);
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
  const provenanceById = useRecallProvenance(recalls);
  const columns = useMemo(
    () => (workspace ? recallColumns(workspace, provenanceById) : []),
    [workspace, provenanceById],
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
      <RecallStats workspace={workspace} recalls={recalls} loading={loading} />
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

/** The four counts across the top of the list. */
function RecallStats({
  workspace,
  recalls,
  loading,
}: {
  workspace: Workspace | undefined;
  recalls: Recall[];
  loading: boolean;
}) {
  const classOneCount = recalls.filter((recall) => recall.classification === 1).length;
  const ackCount = recalls.reduce((total, recall) => total + recall.acks, 0);
  let reportCount = 0;
  for (const recall of recalls) {
    reportCount += workspace?.lots.find((lot) => lot.id === recall.lotId)?.reportCount ?? 0;
  }
  return (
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
        value={classOneCount}
        hint="Serious risk to health"
        icon={<Siren aria-hidden />}
        tone={classOneCount ? "danger" : "default"}
        loading={loading}
      />
      <Stat
        label="Acknowledgements"
        value={ackCount}
        hint="Anonymous proofs received"
        icon={<Bell aria-hidden />}
        loading={loading}
      />
      <Stat
        label="Safety reports"
        value={reportCount}
        hint="On recalled lots"
        icon={<MessageSquareWarning aria-hidden />}
        loading={loading}
      />
    </div>
  );
}
