/**
 * "Audit journal" for the network operator and auditors: the latest committed operations and who
 * performed each one, with a search box, an operation filter and a JSON export of what is shown.
 */
import { Download, ScrollText, Search, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Button,
  Callout,
  DataTable,
  EmptyState,
  Hash,
  Input,
  PageHeader,
  Select,
  type Column,
} from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useAudit, useWorkspace } from "@/lib/api/queries";
import type { AuditRow } from "@/lib/api/types";
import { commandLabel } from "@/lib/console/commands";
import { saveBlob } from "@/lib/download";
import { formatDateTimeMs } from "@/lib/format";

/** The operation filter's value for "no filter". */
const ALL_OPERATIONS = "all";

/** Looks up a staff member's name by actor id; undefined when the id isn't known. */
type ActorNameLookup = (id: string) => string | undefined;

function exportJournal(rows: AuditRow[]) {
  const json = new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" });
  saveBlob(json, "lotus-audit-journal.json");
}

/** Everything a search looks through for one row, in lower case. */
function searchableText(row: AuditRow, actorName: ActorNameLookup) {
  return [row.requestId, row.actorId, actorName(row.actorId) ?? "", commandLabel(row.command)]
    .join(" ")
    .toLowerCase();
}

function auditColumns(actorName: ActorNameLookup): Column<AuditRow>[] {
  return [
    {
      id: "operation",
      header: "Operation",
      primary: true,
      sortValue: (row) => commandLabel(row.command),
      cell: (row) => <span className="font-medium text-fg">{commandLabel(row.command)}</span>,
    },
    {
      id: "seq",
      header: "Sequence",
      align: "right",
      sortValue: (row) => row.seq,
      cell: (row) => row.seq,
    },
    {
      id: "actor",
      header: "Actor",
      cell: (row) =>
        actorName(row.actorId) ?? <Hash value={row.actorId} label="Actor id" head={10} />,
    },
    {
      id: "request",
      header: "Transaction",
      // On Fabric an operation has a transaction id; otherwise its request id identifies it.
      cell: (row) =>
        row.txId ? (
          <Hash value={row.txId} label="Fabric transaction id" />
        ) : (
          <Hash value={row.requestId} label="Request id" />
        ),
    },
    {
      id: "time",
      header: "Committed",
      sortValue: (row) => row.at,
      cell: (row) => formatDateTimeMs(row.at * 1000),
    },
  ];
}

export default function AuditSection() {
  const audit = useAudit();
  const workspace = useWorkspace();
  const [query, setQuery] = useState("");
  const [operationFilter, setOperationFilter] = useState(ALL_OPERATIONS);
  const rows = useMemo(() => audit.data?.rows ?? [], [audit.data]);

  const actorName = useMemo<ActorNameLookup>(() => {
    const namesById = new Map(workspace.data?.actors.map((actor) => [actor.id, actor.name]));
    // Anonymous proofs are submitted by the API's relay, which has no staff account to look up.
    return (id: string) => (id === "anonymous-relay" ? "Anonymous relay" : namesById.get(id));
  }, [workspace.data]);

  // Each operation that appears in the journal, once, for the filter.
  const operationNames = useMemo(() => [...new Set(rows.map((row) => row.command))].sort(), [rows]);

  const shownRows = useMemo(() => {
    const searchText = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (operationFilter !== ALL_OPERATIONS && row.command !== operationFilter) return false;
      return !searchText || searchableText(row, actorName).includes(searchText);
    });
  }, [rows, query, operationFilter, actorName]);

  const columns = useMemo(() => auditColumns(actorName), [actorName]);

  return (
    <>
      <PageHeader
        title="Audit journal"
        description="The latest 200 committed operations and who performed each one."
        actions={
          <Button
            variant="secondary"
            leadingIcon={<Download aria-hidden />}
            disabled={shownRows.length === 0}
            onClick={() => exportJournal(shownRows)}
          >
            Export JSON
          </Button>
        }
      />
      <Callout tone="neutral" icon={<ShieldCheck aria-hidden />} className="mb-4">
        {audit.data?.note ?? "Committed operation journal."} It holds operations and staff ids, and
        no patient data.
      </Callout>
      <JournalFilters
        query={query}
        onQueryChange={setQuery}
        operation={operationFilter}
        onOperationChange={setOperationFilter}
        operationNames={operationNames}
      />
      {audit.isError && (
        <Callout tone="danger" title="Couldn’t load the journal" className="mb-4">
          {errorMessage(audit.error)}
        </Callout>
      )}
      <DataTable
        caption="Audit journal"
        columns={columns}
        rows={shownRows}
        rowKey={(row) => String(row.seq)}
        loading={audit.isPending}
        initialSort={{ id: "seq", direction: "desc" }}
        empty={
          <EmptyState
            icon={<ScrollText aria-hidden />}
            title={rows.length ? "Nothing matches these filters" : "No operations yet"}
            description={
              rows.length
                ? "Clear the search or choose another operation."
                : "Every committed operation appears here, starting with the first organization you approve."
            }
          />
        }
      />
    </>
  );
}

/** The search box and the operation filter above the table. */
function JournalFilters({
  query,
  onQueryChange,
  operation,
  onOperationChange,
  operationNames,
}: {
  query: string;
  onQueryChange: (query: string) => void;
  operation: string;
  onOperationChange: (operation: string) => void;
  operationNames: string[];
}) {
  return (
    <div className="mb-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_240px]">
      <Input
        aria-label="Search the journal"
        placeholder="Search by operation, actor or transaction"
        leadingIcon={<Search aria-hidden />}
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
      />
      <Select
        aria-label="Filter by operation"
        value={operation}
        onValueChange={onOperationChange}
        options={[
          { value: ALL_OPERATIONS, label: "All operations" },
          ...operationNames.map((value) => ({ value, label: commandLabel(value) })),
        ]}
      />
    </div>
  );
}
