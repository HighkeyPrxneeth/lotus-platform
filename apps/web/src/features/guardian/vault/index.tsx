// The guardian vault: where a guardian keeps one share of someone else's patient secret, encrypted
// on this browser. They unlock it, show it to the patient during a recovery, lock it, or delete it.
// This app is in English only.
import { EyeOff, KeyRound, Lock, ShieldCheck, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import {
  Button,
  Callout,
  Card,
  Checkbox,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
  EmptyState,
  Field,
  PageHeader,
  PasswordInput,
  QRCode,
  Skeleton,
  Textarea,
} from "@/design";
import { errorMessage } from "@/lib/api/client";
import { formatDateMs } from "@/lib/format";
import { openHeldShare, removeHeldShare, type HeldShare } from "@/lib/patient/guardian-vault";
import { useGuardian } from "../use-guardian";

export default function GuardianVaultScreen() {
  const { hasStoredShare, heldShare } = useGuardian();
  if (hasStoredShare === null) return <Skeleton className="h-48 rounded-xl" />;
  if (!hasStoredShare) return <NoShareYet />;
  return heldShare ? <OpenShare heldShare={heldShare} /> : <UnlockShare />;
}

function NoShareYet() {
  return (
    <>
      <PageHeader title="Your share" />
      <Card>
        <EmptyState
          icon={<KeyRound aria-hidden />}
          title="You aren't holding a share"
          description="When someone asks you to be their guardian, you'll keep one piece of their recovery key here. It says nothing about their medicines."
          action={
            <Button asChild>
              <Link to="/guardian/accept">Accept a share</Link>
            </Button>
          }
        />
      </Card>
    </>
  );
}

function UnlockShare() {
  const { open } = useGuardian();
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [failureText, setFailureText] = useState<string | null>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setFailureText(null);
    try {
      open(await openHeldShare(passphrase));
    } catch (failure) {
      setFailureText(errorMessage(failure));
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <PageHeader title="Your share" description="Encrypted on this browser. Unlock it to view." />
      <Field label="Your guardian passphrase">
        <PasswordInput
          value={passphrase}
          onChange={(event) => setPassphrase(event.target.value)}
          autoComplete="current-password"
          className="h-12 text-lg"
        />
      </Field>
      {failureText && <Callout tone="danger">{failureText}</Callout>}
      <Button type="submit" className="h-12 w-full text-lg" loading={busy} disabled={!passphrase}>
        Unlock
      </Button>
    </form>
  );
}

function OpenShare({ heldShare }: { heldShare: HeldShare }) {
  const { lock, forget } = useGuardian();
  // Kept here, not in ReleaseConfirm, so the box stays ticked after "Hide share".
  const [confirmed, setConfirmed] = useState(false);
  const [showingShare, setShowingShare] = useState(false);
  const shareText = JSON.stringify(heldShare.handover);

  return (
    <>
      <PageHeader title="Your share" />
      <div className="grid gap-4">
        <ShareSummary heldShare={heldShare} />

        {showingShare ? (
          <ReleasedShare shareText={shareText} onHide={() => setShowingShare(false)} />
        ) : (
          <ReleaseConfirm
            confirmed={confirmed}
            onConfirmedChange={setConfirmed}
            onRelease={() => setShowingShare(true)}
          />
        )}

        <Button
          variant="secondary"
          className="h-11"
          onClick={lock}
          leadingIcon={<Lock aria-hidden />}
        >
          Lock
        </Button>
        <DeleteShareDialog
          onDelete={async () => {
            await removeHeldShare();
            forget();
          }}
        />
      </div>
    </>
  );
}

function ShareSummary({ heldShare }: { heldShare: HeldShare }) {
  return (
    <Card className="p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-text [&_svg]:size-5">
          <ShieldCheck aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-lg font-semibold text-fg">One share, safely held</p>
          <p className="mt-0.5 text-sm text-fg-muted">
            {heldShare.handover.name ? `Given to ${heldShare.handover.name}. ` : ""}
            Accepted {formatDateMs(heldShare.acceptedAt)}.
          </p>
        </div>
      </div>
      <p className="mt-3 text-base text-fg-muted">
        One share alone reveals nothing. It contains no medicines and no name.
      </p>
    </Card>
  );
}

/** Asks the guardian to confirm who is asking before the share can be shown. */
function ReleaseConfirm({
  confirmed,
  onConfirmedChange,
  onRelease,
}: {
  confirmed: boolean;
  onConfirmedChange: (confirmed: boolean) => void;
  onRelease: () => void;
}) {
  return (
    <Card className="grid gap-3 p-5">
      <h2 className="text-lg font-semibold text-fg">Release to the patient</h2>
      <p className="text-base text-fg-muted">
        Only when they ask you directly, in person or on a call you trust.
      </p>
      <Checkbox
        label="I've confirmed it's really them"
        checked={confirmed}
        onCheckedChange={(state) => onConfirmedChange(state === true)}
      />
      <Button className="h-12 w-full text-lg" disabled={!confirmed} onClick={onRelease}>
        Show share
      </Button>
    </Card>
  );
}

/**
 * The share as a QR code for the patient's recovery screen, and as text for when scanning fails.
 */
function ReleasedShare({ shareText, onHide }: { shareText: string; onHide: () => void }) {
  return (
    <Card className="grid justify-items-center gap-3 p-5" data-testid="release">
      <QRCode value={shareText} size={240} label="Guardian share code" />
      <p className="text-center text-base text-fg-muted">
        Let them scan this in their recovery screen.
      </p>
      <details className="w-full">
        <summary className="cursor-pointer text-center text-sm text-fg-muted">
          Can't scan? Show as text
        </summary>
        <Textarea
          readOnly
          rows={4}
          aria-label="Share as text"
          value={shareText}
          className="mt-2 font-mono text-xs break-all"
        />
      </details>
      <Button
        variant="secondary"
        className="h-11 w-full"
        onClick={onHide}
        leadingIcon={<EyeOff aria-hidden />}
      >
        Hide share
      </Button>
    </Card>
  );
}

function DeleteShareDialog({ onDelete }: { onDelete: () => Promise<void> }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" className="h-11" leadingIcon={<Trash2 aria-hidden />}>
          Delete this share
        </Button>
      </DialogTrigger>
      <DialogContent
        size="sm"
        title="Delete this share?"
        description="Do this if the patient replaced their guardians. It can't be undone."
        footer={
          <>
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button variant="danger" onClick={onDelete}>
              Delete share
            </Button>
          </>
        }
      />
    </Dialog>
  );
}
