/**
 * "Recall sources" for the safety authority: official recall notices pulled from openFDA (the US
 * Food and Drug Administration's public data service) or imported from a saved file, each matched
 * to the exact registered lots it names. Importing a notice never issues a recall by itself.
 */
import { CloudDownload, FileJson2, Inbox } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Button,
  Callout,
  DataTable,
  EmptyState,
  Hash,
  PageHeader,
  StatusPill,
  Tabs,
  TabsList,
  TabsTrigger,
  toast,
  type Column,
} from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useFetchImports, useImportEvents, useImports, useWorkspace } from "@/lib/api/queries";
import type { ImportItem } from "@/lib/api/types";
import { latestNotices, noticeTitle } from "@/lib/console/notices";
import { ImportSheet } from "./ImportSheet";
import { NoticeSheet } from "./NoticeSheet";

type Filter = "all" | ImportItem["status"];

/** How many registered lots the notice matched exactly, or "Unresolved" when none could be. */
function LotMatchCell({ item }: { item: ImportItem }) {
  if (item.status === "unresolved") return <StatusPill tone="warning">Unresolved</StatusPill>;
  return (
    <StatusPill tone="success">
      {item.lotIds.length} exact {item.lotIds.length === 1 ? "lot" : "lots"}
    </StatusPill>
  );
}

const columns: Column<ImportItem>[] = [
  {
    id: "notice",
    header: "Notice",
    primary: true,
    sortValue: (item) => noticeTitle(item.source),
    cell: (item) => (
      <div className="max-w-md min-w-0">
        <div className="truncate font-medium text-fg">{noticeTitle(item.source)}</div>
        <div className="truncate text-sm font-normal text-fg-subtle">
          {item.source.product_description ?? "No product description in the source"}
        </div>
      </div>
    ),
  },
  {
    id: "class",
    header: "Source class",
    sortValue: (item) => item.source.classification ?? "",
    cell: (item) => item.source.classification ?? <span className="text-fg-subtle">Not given</span>,
  },
  {
    id: "status",
    header: "Lot match",
    sortValue: (item) => item.status,
    cell: (item) => <LotMatchCell item={item} />,
  },
  {
    // The SHA-256 digest of the notice exactly as published, so it can be shown to be unchanged.
    id: "digest",
    header: "Source digest",
    hideOnMobile: true,
    cell: (item) => <Hash value={item.sourceDigest} label="Source digest" />,
  },
];

export default function ImportsSection() {
  const workspaceQuery = useWorkspace();
  const importsQuery = useImports();
  const fetchOfficial = useFetchImports();
  const importEvents = useImportEvents();
  const [importing, setImporting] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [openedNotice, setOpenedNotice] = useState<ImportItem | null>(null);

  const notices = useMemo(() => latestNotices(importsQuery.data ?? []), [importsQuery.data]);
  const unresolved = notices.filter((item) => item.status === "unresolved").length;
  const rows = filter === "all" ? notices : notices.filter((item) => item.status === filter);

  // Two steps: the API fetches the current notices from openFDA, then they are imported and
  // matched to lots like any saved file.
  const fetchNotices = async () => {
    try {
      const source = await fetchOfficial.mutateAsync();
      await importEvents.mutateAsync(source.events);
      toast.success(`${source.events.length} official notices imported`, {
        description: "No recall was issued. Review the lot matches.",
      });
    } catch {
      // Shown in the callout below, with the suggestion to import a saved file.
    }
  };

  // While the import sheet is open it reports its own progress and errors, so the page doesn't.
  const busy = fetchOfficial.isPending || (importEvents.isPending && !importing);
  const failure = fetchOfficial.error ?? (importing ? null : importEvents.error);

  return (
    <>
      <PageHeader
        title="Recall sources"
        description="Match official enforcement notices to exact registered lots. Importing never issues a recall."
        actions={
          <>
            <Button
              variant="secondary"
              leadingIcon={<FileJson2 aria-hidden />}
              onClick={() => setImporting(true)}
            >
              Import JSON
            </Button>
            <Button
              loading={busy}
              leadingIcon={<CloudDownload aria-hidden />}
              onClick={fetchNotices}
            >
              Fetch from openFDA
            </Button>
          </>
        }
      />
      {failure && (
        <Callout tone="danger" title="Couldn’t fetch official notices" className="mb-4">
          {errorMessage(failure)}
        </Callout>
      )}
      <NoticeFilterTabs
        filter={filter}
        onFilter={setFilter}
        total={notices.length}
        unresolved={unresolved}
      />
      <DataTable
        caption="Imported source notices"
        columns={columns}
        rows={rows}
        rowKey={(item) => item.sourceDigest}
        loading={importsQuery.isPending}
        onRowClick={setOpenedNotice}
        empty={
          <EmptyState
            icon={<Inbox aria-hidden />}
            title={filter === "all" ? "No notices imported" : "No notices in this view"}
            description={
              filter === "all"
                ? "Fetch ongoing enforcement notices from openFDA, or import a saved JSON file. Each one is kept exactly as published and matched to exact lots."
                : "Choose another filter to see the rest of the imported notices."
            }
          />
        }
      />
      {importsQuery.isError && (
        <Callout tone="danger" title="Couldn’t load imported notices" className="mt-4">
          {errorMessage(importsQuery.error)}
        </Callout>
      )}
      <p className="mt-3 text-sm text-fg-muted">
        Lots are matched when a notice is imported. Import it again after registering new lots.
      </p>
      <ImportSheet open={importing} onOpenChange={setImporting} />
      <NoticeSheet
        item={openedNotice}
        lots={workspaceQuery.data?.lots ?? []}
        onClose={() => setOpenedNotice(null)}
      />
    </>
  );
}

/** All, exact matches or unresolved, each tab with its count. */
function NoticeFilterTabs({
  filter,
  onFilter,
  total,
  unresolved,
}: {
  filter: Filter;
  onFilter: (filter: Filter) => void;
  total: number;
  unresolved: number;
}) {
  return (
    <Tabs value={filter} onValueChange={(value) => onFilter(value as Filter)} className="mb-4">
      <TabsList aria-label="Filter notices by lot match">
        <TabsTrigger value="all" count={total}>
          All
        </TabsTrigger>
        <TabsTrigger value="exact-candidates" count={total - unresolved}>
          Exact lots
        </TabsTrigger>
        <TabsTrigger value="unresolved" count={unresolved}>
          Unresolved
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );
}
