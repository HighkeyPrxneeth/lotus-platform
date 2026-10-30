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
import { heldLots, lotById, returnableLots, sumUnits, toUnits } from "@/lib/supply";
import { DocumentAction } from "../supply/DocumentAction";
import { LotCell } from "../supply/LotCell";
import type { LossEntry } from "./categories";
import { RecordLossSheet } from "./RecordLossSheet";
import { useLossLog } from "./use-loss-log";

interface LotTotal {
  lotId: string;
  lost: bigint;
  itemized: bigint;
}

const totalColumns = (workspace: Workspace): Column<LotTotal>[] => [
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
  {
    id: "itemized",
    header: "Itemized below",
    align: "right",
    cell: (row) => formatQuantity(row.itemized),
  },
  {
    id: "others",
    header: "Recorded by colleagues",
    align: "right",
    hideOnMobile: true,
    cell: (row) => formatQuantity(row.lost > row.itemized ? row.lost - row.itemized : 0n),
  },
];

const entryColumns = (workspace: Workspace): Column<LossEntry>[] => [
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
  { id: "kind", header: "Type", cell: (entry) => <Badge>{entry.kind}</Badge> },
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
  const log = useLossLog();
  const [recording, setRecording] = useState(false);

  const lots = workspace ? returnableLots(workspace) : [];
  const totals = useMemo<LotTotal[]>(() => {
    if (!workspace) return [];
    return heldLots(workspace, ({ stock }) => toUnits(stock.shrinkage) > 0n).map(
      ({ lot, stock }) => ({
        lotId: lot.id,
        lost: toUnits(stock.shrinkage),
        itemized: sumUnits(
          log.items.filter((entry) => entry.lotId === lot.id).map((entry) => entry.quantity),
        ),
      }),
    );
  }, [workspace, log.items]);
  const lost = totals.reduce((sum, row) => sum + row.lost, 0n);
  const totalTable = useMemo(() => (workspace ? totalColumns(workspace) : []), [workspace]);
  const entryTable = useMemo(() => (workspace ? entryColumns(workspace) : []), [workspace]);

  const record = (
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
      <PageHeader title={section?.title} description={section?.description} actions={record} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat
          loading={isPending}
          label="Units written off"
          value={formatQuantity(lost)}
          tone={lost ? "danger" : "default"}
          icon={<PackageX aria-hidden />}
        />
        <Stat loading={isPending} label="Lots affected" value={totals.length} />
        <Stat
          loading={isPending}
          className="col-span-2 lg:col-span-1"
          label="Entries from your account"
          value={log.items.length}
        />
      </div>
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
          columns={totalTable.length ? totalTable : [{ id: "x", header: "", cell: () => null }]}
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
      {log.items.length > 0 && (
        <Section title="Your entries" description="What you recorded, with reason and evidence.">
          <DataTable
            caption="Loss entries"
            columns={entryTable.length ? entryTable : [{ id: "x", header: "", cell: () => null }]}
            rows={log.items}
            rowKey={(entry) => entry.id}
            initialSort={{ id: "at", direction: "desc" }}
          />
        </Section>
      )}
      <RecordLossSheet open={recording} onOpenChange={setRecording} lots={lots} />
    </>
  );
}
