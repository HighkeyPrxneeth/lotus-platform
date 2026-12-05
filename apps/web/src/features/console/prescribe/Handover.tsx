/**
 * The patient handover card on the "Issue a permit" page: the new permit's QR code and private
 * link, both carrying its one-time secret.
 */
import { CircleCheck, KeyRound } from "lucide-react";
import { Button, Card, CardBody, CardHeader, Callout, Hash, QRCode } from "@/design";
import { formatDate, formatQuantity } from "@/lib/format";
import { permitCode, permitLink, type PermitCredential } from "@/lib/console/permit-credential";
import { CopyField } from "../shared/CopyField";

/** Shown once, straight after the ledger commits: the secret is never stored or shown again. */
export function Handover({
  credential,
  onDone,
}: {
  credential: PermitCredential;
  onDone: () => void;
}) {
  return (
    <Card tone="success" className="lg:sticky lg:top-20">
      <CardHeader
        icon={<CircleCheck aria-hidden className="text-success" />}
        title="Permit issued. Hand it to the patient now"
        description={
          <>
            {formatQuantity(credential.quantity)} units of {credential.namespace} {credential.code},
            valid through {formatDate(credential.expiry)}.
          </>
        }
      />
      <CardBody className="grid gap-5">
        <Callout
          tone="warning"
          icon={<KeyRound aria-hidden />}
          title="The permit secret is shown only this once"
        >
          LOTUS stores only a commitment of it, so nobody can show it again. If the patient loses
          it, issue a new permit.
        </Callout>
        <div className="flex justify-center">
          <QRCode
            value={permitCode(credential)}
            size={296}
            label="Prescription permit QR code for the patient app"
            caption="The patient scans this in Medicines, in their app."
            enlargeLabel="Enlarge QR for scanning"
            className="max-w-full"
          />
        </div>
        <div className="grid gap-1.5">
          <div className="text-sm font-medium text-fg">Private link</div>
          <CopyField
            label="Patient import link"
            value={permitLink(credential, window.location.origin)}
            buttonLabel="Copy link"
          />
          <p className="text-sm text-fg-subtle">
            Anyone with this link can use the permit, so send it only through a channel you trust.
          </p>
        </div>
        <dl className="grid gap-2 border-t border-border pt-4 text-sm">
          <div className="flex items-center justify-between gap-4">
            <dt className="text-fg-muted">Permit id</dt>
            <dd className="min-w-0">
              <Hash value={credential.id} label="Permit id" />
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4">
            <dt className="text-fg-muted">Holder commitment</dt>
            <dd className="min-w-0">
              <Hash value={credential.holderCommit} label="Holder commitment" />
            </dd>
          </div>
        </dl>
        <div>
          <Button variant="secondary" onClick={onDone}>
            Done, patient has it
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}
