import { CircleCheck, KeyRound } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import { Button, Callout, Card, Field, PageHeader, PasswordInput, QrScanner } from "@/design";
import { errorMessage } from "@/lib/api/client";
import { parseHandover, type GuardianHandover } from "@/lib/credentials";
import { acceptShare } from "@/lib/guardian-vault";
import { MIN_PASSPHRASE_LENGTH } from "@/lib/sealed";
import { useGuardian } from "../use-guardian";

export default function AcceptShareScreen() {
  const navigate = useNavigate();
  const { hash } = useLocation();
  const { open, stored } = useGuardian();
  const [handover, setHandover] = useState<GuardianHandover | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A handover link carries the share in the fragment. Take it, then clear it from the address bar.
  useEffect(() => {
    if (!hash.startsWith("#share=")) return;
    try {
      setHandover(parseHandover(hash));
    } catch (failure) {
      setError(errorMessage(failure));
    }
    navigate("/guardian/accept", { replace: true });
  }, [hash, navigate]);

  const read = (text: string) => {
    try {
      setHandover(parseHandover(text));
      setError(null);
    } catch (failure) {
      setError(errorMessage(failure));
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!handover) return;
    if (passphrase.length < MIN_PASSPHRASE_LENGTH)
      return setError(`Use at least ${MIN_PASSPHRASE_LENGTH} characters.`);
    setBusy(true);
    setError(null);
    try {
      open(await acceptShare(handover, passphrase));
      navigate("/guardian", { replace: true });
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Accept a share"
        description="Scan the code from the person you're protecting, or paste their link."
      />
      {handover ? (
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <Card tone="success" className="flex items-center gap-3 p-4">
            <CircleCheck className="size-5 shrink-0 text-success" aria-hidden />
            <div className="min-w-0">
              <p className="text-lg text-fg">Share received</p>
              {handover.name && (
                <p className="truncate text-sm text-fg-muted">Named for you: {handover.name}</p>
              )}
            </div>
          </Card>
          <Field
            label="Your guardian passphrase"
            hint="At least 12 characters. It encrypts this share on this browser."
          >
            <PasswordInput
              value={passphrase}
              onChange={(event) => setPassphrase(event.target.value)}
              autoComplete="new-password"
              className="h-12 text-lg"
            />
          </Field>
          {stored && (
            <Callout tone="warning">This replaces the share already on this browser.</Callout>
          )}
          {error && <Callout tone="danger">{error}</Callout>}
          <Button type="submit" className="h-12 w-full text-lg" loading={busy}>
            Encrypt and keep
          </Button>
          <Button variant="ghost" className="h-11" onClick={() => setHandover(null)}>
            Cancel
          </Button>
        </form>
      ) : (
        <Card className="grid gap-3 p-4">
          <span className="flex size-10 items-center justify-center rounded-full bg-accent-soft text-accent-text [&_svg]:size-5">
            <KeyRound aria-hidden />
          </span>
          <QrScanner
            onResult={read}
            scanLabel="Scan share"
            pasteLabel="Paste the share"
            pastePlaceholder="Paste a share link"
          />
          {error && <Callout tone="danger">{error}</Callout>}
        </Card>
      )}
    </>
  );
}
