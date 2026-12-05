/**
 * "Stock losses" for manufacturers, distributors and pharmacies: record units that were damaged,
 * went missing or were destroyed, so every unit stays accounted for. The ledger keeps these as
 * shrinkage (units that left the stock without being shipped, returned or dispensed), and an
 * entry can never be edited or removed.
 */
import { Lock, PackageX } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Badge,
  Button,
  Callout,
  DataTable,
  EmptyState,
  Hash,
  PageHeader,
  Section,
  Stat,
  type Column,
} from "@/design";
import { useConsoleSection } from "@/app/console/useConsoleSection";
import { useWorkspace } from "@/lib/api/queries";
import type { Workspace } from "@/lib/api/types";
import { formatDate, formatQuantity } from "@/lib/format";
import { heldLots, lotById, returnableLots, toUnits } from "@/lib/console/supply";
import { DocumentAction } from "../supply/DocumentAction";
import { LotCell } from "../supply/LotCell";
import { lossEntries, type LossEntry } from "./categories";
import { RecordLossSheet } from "./RecordLossSheet";
import { useLossLog } from "./use-loss-log";

/** One row of the "By lot" table: the lot's total shrinkage for this organization. */
interface LotTotal {
  lotId: string;
  lost: bigint;
}

const lotTotalColumns = (workspace: Workspace): Column<LotTotal>[] => [
  {
    id: "lot",
    header: "Medicine",
    primary: true,
    sortValue: (row) => lotById(workspace, row.lotId)?.name ?? "",
    cell: (row) => <LotCell lot={lotById(workspace, row.lotId)} />,
  },
  {
    id: "lost",
    header: "Units lost",
    align: "right",
    sortValue: (row) => row.lost,
    cell: (row) => <span className="font-medium">{formatQuantity(row.lost)}</span>,
  },
];

/** The "Entries" table: one row per loss on the ledger. */
const lossEntryColumns = (workspace: Workspace): Column<LossEntry>[] => [
  {
    id: "lot",
    header: "Medicine",
    primary: true,
    cell: (entry) => <LotCell lot={lotById(workspace, entry.lotId)} />,
  },
  {
    id: "at",
    header: "Recorded",
    sortValue: (entry) => entry.at,
    cell: (entry) => <span className="whitespace-nowrap">{formatDate(entry.at)}</span>,
  },
  {
    id: "kind",
    header: "Type",
    cell: (entry) =>
      entry.kind ? <Badge>{entry.kind}</Badge> : <span className="text-fg-subtle">Other</span>,
  },
  {
    id: "units",
    header: "Units",
    align: "right",
    sortValue: (entry) => BigInt(entry.quantity),
    cell: (entry) => formatQuantity(entry.quantity),
  },
  {
    id: "reason",
    header: "Reason",
    cell: (entry) => <span className="line-clamp-2 min-w-40 text-fg-muted">{entry.reason}</span>,
  },
  {
    id: "ledger",
    header: "Ledger id",
    hideOnMobile: true,
    width: "w-32",
    cell: (entry) => <Hash value={entry.id} label="Ledger entry id" className="min-w-24" />,
  },
  {
    id: "evidence",
    header: "Evidence",
    align: "right",
    cell: (entry) =>
      entry.evidence ? (
        <DocumentAction id={entry.evidence.id} digest={entry.evidence.digest} compact />
      ) : (
        <span className="text-fg-subtle">None</span>
      ),
  },
];

export default function LossesSection() {
  const section = useConsoleSection();
  const { data: workspace, isPending } = useWorkspace();
  const lossLog = useLossLog();
  const [recording, setRecording] = useState(false);

  // A loss can come out of available or quarantined stock, the same lots a return can.
  const lots = workspace ? returnableLots(workspace) : [];
  const totals = useMemo<LotTotal[]>(() => {
    if (!workspace) return [];
    return heldLots(workspace, ({ stock }) => toUnits(stock.shrinkage) > 0n).map(
      ({ lot, stock }) => ({
        lotId: lot.id,
        lost: toUnits(stock.shrinkage),
      }),
    );
  }, [workspace]);
  const entries = useMemo(
    () => lossEntries(workspace?.adjustments ?? [], lossLog.items),
    [workspace?.adjustments, lossLog.items],
  );
  const totalLost = totals.reduce((sum, row) => sum + row.lost, 0n);
  const totalsColumns = useMemo(() => (workspace ? lotTotalColumns(workspace) : []), [workspace]);
  const entriesColumns = useMemo(() => (workspace ? lossEntryColumns(workspace) : []), [workspace]);

  const recordButton = (
    <Button
      leadingIcon={<PackageX aria-hidden />}
      disabled={!lots.length}
      onClick={() => setRecording(true)}
    >
      Record a loss
    </Button>
  );

  return (
    <>
      <PageHeader
        title={section?.title}
        description={section?.description}
        actions={recordButton}
      />
      <LossStats
        loading={isPending}
        totalLost={totalLost}
        lotsAffected={totals.length}
        entryCount={entries.length}
      />
      <Callout
        tone="neutral"
        icon={<Lock aria-hidden />}
        title="Losses are permanent"
        className="mb-6"
      >
        Nothing here can be edited or removed. A correction is a further entry, never a change to an
        earlier one.
      </Callout>
      <Section title="By lot" description="Ledger totals for your organization.">
        <DataTable
          caption="Losses by lot"
          // The table needs at least one column, even while the workspace is still loading.
          columns={
            totalsColumns.length ? totalsColumns : [{ id: "x", header: "", cell: () => null }]
          }
          rows={totals}
          rowKey={(row) => row.lotId}
          loading={isPending}
          skeletonRows={2}
          empty={
            <EmptyState
              icon={<PackageX aria-hidden />}
              title="No losses recorded"
              description={
                lots.length
                  ? "When units are damaged, go missing or are destroyed, record them here so every unit stays accounted for."
                  : "Once you hold stock, record any damaged, missing or destroyed units here."
              }
            />
          }
        />
      </Section>
      {entries.length > 0 && (
        <Section title="Entries" description="Every loss on the ledger, with reason and evidence.">
          <DataTable
            caption="Loss entries"
            columns={
              entriesColumns.length ? entriesColumns : [{ id: "x", header: "", cell: () => null }]
            }
            rows={entries}
            rowKey={(entry) => entry.id}
            initialSort={{ id: "at", direction: "desc" }}
          />
        </Section>
      )}
      <RecordLossSheet open={recording} onOpenChange={setRecording} lots={lots} />
    </>
  );
}

/** The three counts across the top of the page. */
function LossStats({
  loading,
  totalLost,
  lotsAffected,
  entryCount,
}: {
  loading: boolean;
  totalLost: bigint;
  lotsAffected: number;
  entryCount: number;
}) {
  return (
    <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-3">
      <Stat
        loading={loading}
        label="Units written off"
        value={formatQuantity(totalLost)}
        tone={totalLost ? "danger" : "default"}
        icon={<PackageX aria-hidden />}
      />
      <Stat loading={loading} label="Lots affected" value={lotsAffected} />
      <Stat
        loading={loading}
        className="col-span-2 lg:col-span-1"
        label="Ledger entries"
        value={entryCount}
      />
    </div>
  );
}
