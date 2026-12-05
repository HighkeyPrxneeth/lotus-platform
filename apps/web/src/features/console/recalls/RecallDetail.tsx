/**
 * One recall's detail page for the safety authority: the notice and patient instructions, the
 * affected stock, anonymous acknowledgements, safety reports and where the decision came from.
 */
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { useMemo } from "react";
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  PageHeader,
  Skeleton,
  StatusPill,
} from "@/design";
import { useWorkspace } from "@/lib/api/queries";
import type { Recall } from "@/lib/api/types";
import { formatDate } from "@/lib/format";
import { useRecallProvenance } from "@/lib/console/recall-sources";
import { recallClassDescriptions } from "@/lib/roles";
import { RecallClassBadge } from "../shared/RecallClassBadge";
import { AcknowledgementsCard } from "./AcknowledgementsCard";
import { AffectedStockCard } from "./AffectedStockCard";
import { ProvenanceCard } from "./ProvenanceCard";
import { SafetyReportsCard } from "./SafetyReportsCard";

export function RecallDetail({ recallId, onBack }: { recallId: string; onBack: () => void }) {
  const workspaceQuery = useWorkspace();
  const workspace = workspaceQuery.data;
  const recall = workspace?.recalls.find((candidate) => candidate.id === recallId);
  const lot = workspace?.lots.find((candidate) => candidate.id === recall?.lotId);
  // The provenance hook takes a list; keep it the same list while the recall is unchanged.
  const recalls = useMemo(() => (recall ? [recall] : []), [recall]);
  const provenance = useRecallProvenance(recalls).get(recallId);

  const backButton = (
    <Button
      variant="ghost"
      size="sm"
      className="-ml-2.5 mb-2"
      leadingIcon={<ArrowLeft aria-hidden />}
      onClick={onBack}
    >
      All recalls
    </Button>
  );

  if (workspaceQuery.isPending)
    return (
      <div aria-busy="true">
        {backButton}
        <Skeleton className="h-8 w-72" />
        <Skeleton className="mt-6 h-40" />
      </div>
    );

  if (!workspace || !recall || !lot)
    return (
      <>
        {backButton}
        <EmptyState
          bordered
          icon={<ShieldAlert aria-hidden />}
          title="This recall isn’t on the ledger"
          description="The link may be wrong, or the recall may belong to another network."
        />
      </>
    );

  return (
    <>
      {backButton}
      <PageHeader
        eyebrow={`Lot ${lot.lotNumber} · ${lot.manufacturer}`}
        title={lot.name}
        description={recallClassDescriptions[recall.classification]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <RecallClassBadge classification={recall.classification} />
            <StatusPill tone="danger">Dispensing blocked</StatusPill>
          </div>
        }
      />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="grid min-w-0 gap-4">
          <RecallNoticeCard recall={recall} />
          <AffectedStockCard lot={lot} recall={recall} />
          <AcknowledgementsCard recall={recall} />
        </div>
        <div className="grid min-w-0 gap-4">
          <SafetyReportsCard lot={lot} />
          <ProvenanceCard
            recall={recall}
            lot={lot}
            provenance={provenance}
            issuer={
              workspace.organizations.find((organization) => organization.id === recall.regulatorId)
                ?.name
            }
          />
        </div>
      </div>
    </>
  );
}

/** The recall's reason and the instructions patients see. */
function RecallNoticeCard({ recall }: { recall: Recall }) {
  return (
    <Card>
      <CardHeader title="Recall notice" description={`Issued ${formatDate(recall.issuedAt)}`} />
      <CardBody className="grid gap-4">
        <div>
          <h4 className="text-sm font-medium text-fg-muted">Reason</h4>
          <p className="mt-1 whitespace-pre-wrap text-fg">{recall.reason}</p>
        </div>
        <div>
          <h4 className="text-sm font-medium text-fg-muted">Patient instructions</h4>
          <p className="mt-1 whitespace-pre-wrap text-fg">{recall.instructions}</p>
        </div>
      </CardBody>
    </Card>
  );
}
