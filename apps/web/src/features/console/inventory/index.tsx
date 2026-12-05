/**
 * The Inventory screen for manufacturers, distributors and pharmacies (their own stock) and for
 * auditors (every organization's stock). Each lot's units are split into stock buckets: separate
 * counts for available, in transit, quarantined, dispensed, returned and lost ("shrinkage") units,
 * so every unit is always in exactly one place.
 */
import { Boxes, ShieldOff } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import {
  DataTable,
  EmptyState,
  IconButton,
  PageHeader,
  Section,
  Stat,
  buttonClasses,
  type Column,
} from "@/design";
import { useConsoleSection } from "@/app/console/useConsoleSection";
import { useWorkspace } from "@/lib/api/queries";
import type { Role, Stock, Workspace } from "@/lib/api/types";
import { formatQuantity } from "@/lib/format";
import {
  BUCKETS,
  bucketValues,
  lotById,
  lotState,
  orgName,
  type BucketKey,
  type HeldLot,
} from "@/lib/console/supply";
import { FilterInput, matchesLot } from "../supply/FilterInput";
import { LotCell, LotStatus } from "../supply/LotCell";
import { BucketLegend, StockBar } from "../supply/StockBar";
import { QuarantineDialog } from "./QuarantineDialog";

/** A right-aligned number column for one stock bucket. Zero is shown faintly. */
const bucketColumn = (key: BucketKey, header: string): Column<Stock> => ({
  id: key,
  header,
  align: "right",
  sortValue: (stock) => bucketValues(stock)[key],
  cell: (stock) => {
    const value = bucketValues(stock)[key];
    return (
      <span className={value === 0n ? "text-fg-subtle" : undefined}>{formatQuantity(value)}</span>
    );
  },
});

/** Auditors see every organization's stock, so they get a column saying whose it is. */
const organizationColumn = (workspace: Workspace): Column<Stock> => ({
  id: "org",
  header: "Organization",
  sortValue: (stock: Stock) => orgName(workspace, stock.orgId),
  cell: (stock: Stock) => orgName(workspace, stock.orgId),
});

/**
 * A button to move available units into quarantine (held aside: they can't be shipped or
 * dispensed, only returned or written off). Only for the organization's own stock.
 */
const quarantineColumn = (
  workspace: Workspace,
  onQuarantine: (held: HeldLot) => void,
): Column<Stock> => ({
  id: "actions",
  header: <span className="sr-only">Actions</span>,
  align: "right" as const,
  cell: (stock: Stock) => {
    const lot = lotById(workspace, stock.lotId);
    if (!lot || bucketValues(stock).available === 0n) return null;
    return (
      <IconButton
        size="sm"
        variant="secondary"
        icon={<ShieldOff aria-hidden />}
        label={`Quarantine ${lot.name} lot ${lot.lotNumber}`}
        onClick={() => onQuarantine({ lot, stock })}
      />
    );
  },
});

/**
 * The table's columns. `oversight` is the auditor's read-only view of every organization: it adds
 * the organization column and drops the quarantine action.
 */
function stockColumns(
  workspace: Workspace,
  oversight: boolean,
  onQuarantine: (held: HeldLot) => void,
): Column<Stock>[] {
  return [
    {
      id: "lot",
      header: "Medicine",
      primary: true,
      sortValue: (stock) => lotById(workspace, stock.lotId)?.name ?? "",
      cell: (stock) => {
        const lot = lotById(workspace, stock.lotId);
        return (
          <div className="flex min-w-0 items-center gap-2">
            <LotCell lot={lot} />
            {lot && lotState(lot) !== "active" && <LotStatus lot={lot} />}
          </div>
        );
      },
    },
    ...(oversight ? [organizationColumn(workspace)] : []),
    {
      id: "bar",
      header: "Split",
      width: "w-28",
      cell: (stock) => <StockBar stock={stock} className="ml-auto w-20 sm:ml-0" />,
    },
    ...BUCKETS.map((bucket) => bucketColumn(bucket.key, bucket.label)),
    ...(oversight ? [] : [quarantineColumn(workspace, onQuarantine)]),
  ];
}

/** Any quarantined units are a warning and any lost units are a danger; the rest stay plain. */
function bucketTone(key: BucketKey, total: bigint) {
  if (key === "quarantine" && total > 0n) return "warning";
  if (key === "shrinkage" && total > 0n) return "danger";
  return "default";
}

export default function InventorySection() {
  const section = useConsoleSection();
  const { data: workspace, isPending } = useWorkspace();
  const [filterText, setFilterText] = useState("");
  const [quarantining, setQuarantining] = useState<HeldLot | null>(null);
  const oversight = workspace?.user.role === "auditor";

  const stocks = useMemo(() => {
    if (!workspace) return [];
    // A lot that passed straight through leaves every bucket at zero and has nothing to show.
    return workspace.stocks.filter(
      (stock) =>
        (oversight || stock.orgId === workspace.user.orgId) &&
        Object.values(bucketValues(stock)).some((value) => value > 0n),
    );
  }, [workspace, oversight]);
  const rows = workspace
    ? stocks.filter((stock) => matchesLot(lotById(workspace, stock.lotId), filterText))
    : [];
  const tableColumns = useMemo(
    () => (workspace ? stockColumns(workspace, oversight, setQuarantining) : []),
    [workspace, oversight],
  );
  const total = (key: BucketKey) =>
    stocks.reduce((sum, stock) => sum + bucketValues(stock)[key], 0n);

  return (
    <>
      <PageHeader title={section?.title} description={section?.description} />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {BUCKETS.map((bucket) => (
          <Stat
            key={bucket.key}
            loading={isPending}
            label={bucket.label}
            value={formatQuantity(total(bucket.key))}
            tone={bucketTone(bucket.key, total(bucket.key))}
          />
        ))}
      </div>
      <Section>
        {stocks.length > 0 && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <FilterInput
              value={filterText}
              onChange={setFilterText}
              label="Filter by medicine or lot"
            />
            <BucketLegend />
          </div>
        )}
        <DataTable
          compact
          caption="Stock by lot"
          // The table needs at least one column, even while the workspace is still loading.
          columns={tableColumns.length ? tableColumns : [{ id: "x", header: "", cell: () => null }]}
          rows={rows}
          rowKey={(stock) => `${stock.lotId}:${stock.orgId}`}
          loading={isPending}
          empty={
            stocks.length ? (
              <EmptyState title="No lots match" description="Try another name, code or lot." />
            ) : (
              <NoStock oversight={oversight} role={workspace?.user.role} />
            )
          }
        />
      </Section>
      <QuarantineDialog held={quarantining} onClose={() => setQuarantining(null)} />
    </>
  );
}

/** The empty table. Manufacturers create stock by registering lots, so only others get a link. */
function NoStock({ oversight, role }: { oversight: boolean; role: Role | undefined }) {
  return (
    <EmptyState
      icon={<Boxes aria-hidden />}
      title="No stock on record"
      description={
        oversight
          ? "Stock appears here once a manufacturer registers a lot."
          : "Stock is counted only after your organization accepts custody of it."
      }
      action={
        oversight || role === "manufacturer" ? undefined : (
          <Link to="/console/incoming" className={buttonClasses("primary")}>
            Open incoming
          </Link>
        )
      }
    />
  );
}
