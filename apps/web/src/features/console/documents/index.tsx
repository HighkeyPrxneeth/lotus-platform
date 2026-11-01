import { FileText, FileUp, Globe, Lock } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Badge,
  Button,
  Callout,
  DataTable,
  EmptyState,
  Hash,
  PageHeader,
  type Column,
} from "@/design";
import { useConsoleSection } from "@/app/console/useConsoleSection";
import { useWorkspace } from "@/lib/api/queries";
import { useDocumentIndex } from "@/lib/console/use-documents";
import { DocumentAction } from "../supply/DocumentAction";
import { documentRows, type DocumentRow } from "./rows";
import { UploadSheet } from "./UploadSheet";

function columns(
  verified: Record<string, string>,
  remember: (id: string, digest: string) => void,
): Column<DocumentRow>[] {
  return [
    {
      id: "title",
      header: "Document",
      primary: true,
      sortValue: (row) => row.title,
      cell: (row) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-fg">{row.title}</div>
          <div className="truncate text-sm text-fg-subtle">{row.subject}</div>
        </div>
      ),
    },
    {
      id: "access",
      header: "Access",
      cell: (row) =>
        !row.record ? (
          <span className="text-fg-subtle">Set by owner</span>
        ) : row.record.public ? (
          <Badge tone="info" icon={<Globe aria-hidden />}>
            Public
          </Badge>
        ) : (
          <Badge icon={<Lock aria-hidden />}>Organization</Badge>
        ),
    },
    {
      id: "digest",
      header: "SHA-256",
      cell: (row) => {
        const digest = row.record?.digest ?? verified[row.id];
        return digest ? (
          <Hash value={digest} label="SHA-256 digest" head={8} tail={6} />
        ) : (
          <span className="text-fg-subtle">Shown after verifying</span>
        );
      },
    },
    {
      id: "storage",
      header: "Stored in",
      cell: (row) =>
        row.record?.cid ? (
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <Badge>IPFS</Badge>
            <Hash value={row.record.cid} label="IPFS CID" head={8} tail={6} />
          </span>
        ) : (
          <span className="text-fg-muted">Encrypted store</span>
        ),
    },
    {
      id: "actions",
      header: <span className="sr-only">Actions</span>,
      align: "right",
      cell: (row) => (
        <DocumentAction
          id={row.id}
          digest={row.record?.digest}
          compact
          onVerified={(digest) => remember(row.id, digest)}
        />
      ),
    },
  ];
}

export default function DocumentsSection() {
  const section = useConsoleSection();
  const { data: workspace, isPending } = useWorkspace();
  const index = useDocumentIndex();
  const [uploading, setUploading] = useState(false);
  const [verified, setVerified] = useState<Record<string, string>>({});

  const rows = useMemo(
    () => (workspace ? documentRows(workspace, index.items) : []),
    [workspace, index.items],
  );
  const tableColumns = useMemo(
    () =>
      columns(verified, (id, digest) => setVerified((current) => ({ ...current, [id]: digest }))),
    [verified],
  );

  const upload = (
    <Button leadingIcon={<FileUp aria-hidden />} onClick={() => setUploading(true)}>
      Store document
    </Button>
  );

  return (
    <>
      <PageHeader title={section?.title} description={section?.description} actions={upload} />
      {rows.length > 0 && (
        <Callout tone="neutral" className="mb-4">
          Every download is hashed in your browser and compared with the recorded digest. A file
          that doesn’t match is never saved.
        </Callout>
      )}
      <DataTable
        caption="Documents"
        columns={tableColumns}
        rows={rows}
        rowKey={(row) => row.id}
        loading={isPending || index.isPending}
        initialSort={{ id: "title", direction: "asc" }}
        empty={
          <EmptyState
            icon={<FileText aria-hidden />}
            title="No documents yet"
            description="Certificates attached to lots and manifests attached to shipments appear here. You can also store a document directly."
            action={upload}
          />
        }
      />
      <UploadSheet open={uploading} onOpenChange={setUploading} />
    </>
  );
}
