/**
 * The "Verify & download" button used wherever a stored document is offered. It checks the
 * downloaded bytes against the document's SHA-256 digest (its fingerprint) before saving them.
 */
import { Download, ShieldAlert, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Button, Callout, Hash, StatusPill, toast } from "@/design";
import { errorMessage } from "@/lib/api/client";
import { fetchVerified } from "@/lib/console/documents";
import { saveBlob } from "@/lib/download";

/** Where the check is: not started, running, passed, failed the digest check, or errored. */
type CheckState =
  | { status: "idle" | "checking" }
  | { status: "verified" | "mismatch"; digest: string }
  | { status: "failed"; message: string };

interface DocumentActionProps {
  id: string;
  /** The digest recorded at upload time, when this user uploaded the document. */
  digest?: string;
  /** Show only the outcome pill; for table rows that have no room for the digest. */
  compact?: boolean;
  onVerified?: (digest: string) => void;
}

/**
 * Downloads a document and hashes the bytes in the browser before saving them. A file that does
 * not match its recorded digest is never saved.
 */
export function DocumentAction({ id, digest, compact, onVerified }: DocumentActionProps) {
  const [state, setState] = useState<CheckState>({ status: "idle" });

  const verifyAndDownload = async () => {
    setState({ status: "checking" });
    try {
      const fetched = await fetchVerified(id, digest);
      if (!fetched.verified) {
        setState({ status: "mismatch", digest: fetched.digest });
        return;
      }
      saveBlob(fetched.blob, fetched.name);
      setState({ status: "verified", digest: fetched.digest });
      onVerified?.(fetched.digest);
    } catch (error) {
      // A compact row has no room for an error box, so it shows a toast instead.
      if (compact) {
        toast.error("Couldn’t open this document", { description: errorMessage(error) });
        setState({ status: "idle" });
      } else {
        setState({ status: "failed", message: errorMessage(error) });
      }
    }
  };

  return (
    <div className="flex min-w-0 flex-col items-start gap-1.5 sm:items-stretch">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {state.status === "verified" && (
          <StatusPill tone="success" icon={<ShieldCheck aria-hidden />}>
            Digest verified
          </StatusPill>
        )}
        {state.status === "mismatch" && (
          <StatusPill tone="danger" icon={<ShieldAlert aria-hidden />}>
            Digest mismatch
          </StatusPill>
        )}
        <Button
          size="sm"
          variant="secondary"
          loading={state.status === "checking"}
          leadingIcon={<Download aria-hidden />}
          onClick={verifyAndDownload}
        >
          {state.status === "verified" ? "Download again" : "Verify & download"}
        </Button>
      </div>
      {state.status === "failed" && <Callout tone="danger">{state.message}</Callout>}
      {state.status === "mismatch" && (
        <Callout tone="danger">
          The file was not saved: its bytes don’t match the recorded digest.
        </Callout>
      )}
      {!compact && state.status === "verified" && (
        <div className="flex min-w-0 items-center gap-1.5 text-sm text-fg-subtle">
          SHA-256 <Hash value={state.digest} label="SHA-256 digest" head={10} tail={8} />
        </div>
      )}
    </div>
  );
}
