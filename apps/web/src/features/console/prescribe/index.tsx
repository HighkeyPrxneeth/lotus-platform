/**
 * "Issue a permit" for prescribers: the prescription form on the left, and on the right the
 * one-time patient handover once a permit is issued (or a placeholder explaining it until then).
 */
import { QrCode, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Card, CardBody, CardHeader, EmptyState, PageHeader, Skeleton } from "@/design";
import { useWorkspace } from "@/lib/api/queries";
import type { PermitCredential } from "@/lib/console/permit-credential";
import { Handover } from "./Handover";
import { IssueForm } from "./IssueForm";

export default function PrescribeSection() {
  const workspace = useWorkspace();
  // The credential just issued, kept only while its one-time handover is on screen.
  const [issuedCredential, setIssuedCredential] = useState<PermitCredential | null>(null);

  return (
    <>
      <PageHeader
        title="Issue a permit"
        description="Authorize a product and quantity until a set date. The permit names no patient: only a fresh, single-use credential."
      />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <Card>
          <CardHeader
            title="Prescription details"
            description="Patient details stay out of LOTUS. Keep them in your clinical record."
          />
          <CardBody>
            {workspace.data ? (
              <IssueForm
                workspace={workspace.data}
                onIssued={setIssuedCredential}
                handoverOpen={issuedCredential !== null}
              />
            ) : (
              <div className="grid gap-4" aria-busy="true">
                <Skeleton className="h-9" />
                <Skeleton className="h-9" />
                <Skeleton className="h-9" />
              </div>
            )}
          </CardBody>
        </Card>
        {issuedCredential ? (
          <Handover credential={issuedCredential} onDone={() => setIssuedCredential(null)} />
        ) : (
          <HandoverPlaceholder />
        )}
      </div>
    </>
  );
}

/** Explains the handover before any permit is issued. */
function HandoverPlaceholder() {
  return (
    <Card className="lg:sticky lg:top-20">
      <EmptyState
        icon={<QrCode aria-hidden />}
        title="The patient handover appears here"
        description="Issuing a permit creates a QR code and a private link. The patient imports either one into their app before visiting a pharmacy."
      />
      <p className="flex items-start gap-2 border-t border-border px-5 py-3 text-sm text-fg-muted">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent-text" aria-hidden />
        Only a keccak-256 commitment of the credential reaches the ledger, so permits can’t be
        linked to each other or to a person.
      </p>
    </Card>
  );
}
