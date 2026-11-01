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
import { formatDateTimeMs } from "@/lib/format";

const ALL = "all";

function exportJournal(rows: AuditRow[]) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "lotus-audit-journal.json";
  link.click();
  URL.revokeObjectURL(url);
}

export default function AuditSection() {
  const audit = useAudit();
  const workspace = useWorkspace();
  const [query, setQuery] = useState("");
  const [command, setCommand] = useState(ALL);
  const rows = useMemo(() => audit.data?.rows ?? [], [audit.data]);

  const actorName = useMemo(() => {
    const actors = new Map(workspace.data?.actors.map((a) => [a.id, a.name]));
    return (id: string) => (id === "anonymous-relay" ? "Anonymous relay" : actors.get(id));
  }, [workspace.data]);

  const commands = useMemo(() => [...new Set(rows.map((row) => row.command))].sort(), [rows]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter(
      (row) =>
        (command === ALL || row.command === command) &&
        (!needle ||
          [row.requestId, row.actorId, actorName(row.actorId) ?? "", commandLabel(row.command)]
            .join(" ")
            .toLowerCase()
            .includes(needle)),
    );
  }, [rows, query, command, actorName]);

  const columns = useMemo<Column<AuditRow>[]>(
    () => [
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
        cell: (r) => r.seq,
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
    ],
    [actorName],
  );

  return (
    <>
      <PageHeader
        title="Audit journal"
        description="The latest 200 committed operations and who performed each one."
        actions={
          <Button
            variant="secondary"
            leadingIcon={<Download aria-hidden />}
            disabled={filtered.length === 0}
            onClick={() => exportJournal(filtered)}
          >
            Export JSON
          </Button>
        }
      />
      <Callout tone="neutral" icon={<ShieldCheck aria-hidden />} className="mb-4">
        {audit.data?.note ?? "Committed operation journal."} It holds operations and staff ids, and
        no patient data.
      </Callout>
      <div className="mb-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_240px]">
        <Input
          aria-label="Search the journal"
          placeholder="Search by operation, actor or transaction"
          leadingIcon={<Search aria-hidden />}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Select
          aria-label="Filter by operation"
          value={command}
          onValueChange={setCommand}
          options={[
            { value: ALL, label: "All operations" },
            ...commands.map((value) => ({ value, label: commandLabel(value) })),
          ]}
        />
      </div>
      {audit.isError && (
        <Callout tone="danger" title="Couldn’t load the journal" className="mb-4">
          {errorMessage(audit.error)}
        </Callout>
      )}
      <DataTable
        caption="Audit journal"
        columns={columns}
        rows={filtered}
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
