import { Download, ShieldAlert, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Button, Callout, Hash, StatusPill, toast } from "@/design";
import { errorMessage } from "@/lib/api/client";
import { fetchVerified } from "@/lib/console/documents";
import { saveBlob } from "@/lib/download";

type State =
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
  const [state, setState] = useState<State>({ status: "idle" });

  const run = async () => {
    setState({ status: "checking" });
    try {
      const file = await fetchVerified(id, digest);
      if (!file.verified) return setState({ status: "mismatch", digest: file.digest });
      saveBlob(file.blob, file.name);
      setState({ status: "verified", digest: file.digest });
      onVerified?.(file.digest);
    } catch (error) {
      if (compact) {
        toast.error("Couldn’t open this document", { description: errorMessage(error) });
        setState({ status: "idle" });
      } else setState({ status: "failed", message: errorMessage(error) });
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
          onClick={run}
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
