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
  const { stored, held } = useGuardian();
  if (stored === null) return <Skeleton className="h-48 rounded-xl" />;
  if (!stored)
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
  return held ? <OpenShare held={held} /> : <UnlockShare />;
}

function UnlockShare() {
  const { open } = useGuardian();
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      open(await openHeldShare(passphrase));
    } catch (failure) {
      setError(errorMessage(failure));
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
      {error && <Callout tone="danger">{error}</Callout>}
      <Button type="submit" className="h-12 w-full text-lg" loading={busy} disabled={!passphrase}>
        Unlock
      </Button>
    </form>
  );
}

function OpenShare({ held }: { held: HeldShare }) {
  const { lock, forget } = useGuardian();
  const [confirmed, setConfirmed] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const text = JSON.stringify(held.handover);

  return (
    <>
      <PageHeader title="Your share" />
      <div className="grid gap-4">
        <Card className="p-5">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-text [&_svg]:size-5">
              <ShieldCheck aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-lg font-semibold text-fg">One share, safely held</p>
              <p className="mt-0.5 text-sm text-fg-muted">
                {held.handover.name ? `Given to ${held.handover.name}. ` : ""}
                Accepted {formatDateMs(held.acceptedAt)}.
              </p>
            </div>
          </div>
          <p className="mt-3 text-base text-fg-muted">
            One share alone reveals nothing. It contains no medicines and no name.
          </p>
        </Card>

        {releasing ? (
          <Card className="grid justify-items-center gap-3 p-5" data-testid="release">
            <QRCode value={text} size={240} label="Guardian share code" />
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
                value={text}
                className="mt-2 font-mono text-xs break-all"
              />
            </details>
            <Button
              variant="secondary"
              className="h-11 w-full"
              onClick={() => setReleasing(false)}
              leadingIcon={<EyeOff aria-hidden />}
            >
              Hide share
            </Button>
          </Card>
        ) : (
          <Card className="grid gap-3 p-5">
            <h2 className="text-lg font-semibold text-fg">Release to the patient</h2>
            <p className="text-base text-fg-muted">
              Only when they ask you directly, in person or on a call you trust.
            </p>
            <Checkbox
              label="I've confirmed it's really them"
              checked={confirmed}
              onCheckedChange={(state) => setConfirmed(state === true)}
            />
            <Button
              className="h-12 w-full text-lg"
              disabled={!confirmed}
              onClick={() => setReleasing(true)}
            >
              Show share
            </Button>
          </Card>
        )}

        <Button variant="secondary" className="h-11" onClick={lock} leadingIcon={<Lock aria-hidden />}>
          Lock
        </Button>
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
                <Button
                  variant="danger"
                  onClick={async () => {
                    await removeHeldShare();
                    forget();
                  }}
                >
                  Delete share
                </Button>
              </>
            }
          />
        </Dialog>
      </div>
    </>
  );
}
