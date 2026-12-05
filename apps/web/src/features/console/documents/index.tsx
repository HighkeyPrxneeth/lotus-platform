/**
 * The Documents screen for manufacturers, distributors and pharmacies: certificates, manifests and
 * recall notices this organization can see. Each file's SHA-256 digest (a fingerprint that changes
 * if even one byte changes) is anchored on the ledger, so every download can be checked against it.
 */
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

/** Who may download the file: unknown until the ledger record is visible to this organization. */
function AccessCell({ row }: { row: DocumentRow }) {
  if (!row.record) return <span className="text-fg-subtle">Set by owner</span>;
  if (row.record.public)
    return (
      <Badge tone="info" icon={<Globe aria-hidden />}>
        Public
      </Badge>
    );
  return <Badge icon={<Lock aria-hidden />}>Organization</Badge>;
}

/**
 * The table columns. `verifiedDigests` holds digests this browser computed while verifying a
 * download, for rows whose ledger record isn't visible here; `rememberDigest` adds one.
 */
function documentColumns(
  verifiedDigests: Record<string, string>,
  rememberDigest: (id: string, digest: string) => void,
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
      cell: (row) => <AccessCell row={row} />,
    },
    {
      id: "digest",
      header: "SHA-256",
      cell: (row) => {
        const digest = row.record?.digest ?? verifiedDigests[row.id];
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
          onVerified={(digest) => rememberDigest(row.id, digest)}
        />
      ),
    },
  ];
}

export default function DocumentsSection() {
  const section = useConsoleSection();
  const { data: workspace, isPending } = useWorkspace();
  // Files this user stored, remembered in their sealed draft store (the ledger has no file list).
  const documentIndex = useDocumentIndex();
  const [uploading, setUploading] = useState(false);
  const [verifiedDigests, setVerifiedDigests] = useState<Record<string, string>>({});

  const rows = useMemo(
    () => (workspace ? documentRows(workspace, documentIndex.items) : []),
    [workspace, documentIndex.items],
  );
  const tableColumns = useMemo(
    () =>
      documentColumns(verifiedDigests, (id, digest) =>
        setVerifiedDigests((current) => ({ ...current, [id]: digest })),
      ),
    [verifiedDigests],
  );

  const uploadButton = (
    <Button leadingIcon={<FileUp aria-hidden />} onClick={() => setUploading(true)}>
      Store document
    </Button>
  );

  return (
    <>
      <PageHeader
        title={section?.title}
        description={section?.description}
        actions={uploadButton}
      />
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
        loading={isPending || documentIndex.isPending}
        initialSort={{ id: "title", direction: "asc" }}
        empty={
          <EmptyState
            icon={<FileText aria-hidden />}
            title="No documents yet"
            description="Certificates attached to lots and manifests attached to shipments appear here. You can also store a document directly."
            action={uploadButton}
          />
        }
      />
      <UploadSheet open={uploading} onOpenChange={setUploading} />
    </>
  );
}
