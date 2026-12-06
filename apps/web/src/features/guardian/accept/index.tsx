// Accepting a guardian share: the guardian scans the patient's code or opens their link, then picks
// a passphrase that encrypts the share on this browser. This app is in English only.
import { CircleCheck } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import { Button, Callout, Card, Field, PageHeader, PasswordInput, QrScanner } from "@/design";
import { errorMessage } from "@/lib/api/client";
import { parseHandover, type GuardianHandover } from "@/lib/patient/credentials";
import { acceptShare } from "@/lib/patient/guardian-vault";
import { MIN_PASSPHRASE_LENGTH } from "@/lib/patient/sealed";
import { useGuardian } from "../use-guardian";

export default function AcceptShareScreen() {
  const navigate = useNavigate();
  const { hash } = useLocation();
  const { open, hasStoredShare } = useGuardian();
  const [handover, setHandover] = useState<GuardianHandover | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [failureText, setFailureText] = useState<string | null>(null);

  // A handover link carries the share in the fragment. Take it, then clear it from the address bar.
  useEffect(() => {
    if (!hash.startsWith("#share=")) return;
    try {
      setHandover(parseHandover(hash));
    } catch (failure) {
      setFailureText(errorMessage(failure));
    }
    navigate("/guardian/accept", { replace: true });
  }, [hash, navigate]);

  const readScannedShare = (text: string) => {
    try {
      setHandover(parseHandover(text));
      setFailureText(null);
    } catch (failure) {
      setFailureText(errorMessage(failure));
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!handover) return;
    if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
      setFailureText(`Use at least ${MIN_PASSPHRASE_LENGTH} characters.`);
      return;
    }
    setBusy(true);
    setFailureText(null);
    try {
      open(await acceptShare(handover, passphrase));
      navigate("/guardian", { replace: true });
    } catch (failure) {
      setFailureText(errorMessage(failure));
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
          <ShareReceived guardianName={handover.name} />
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
          {/* A browser keeps one share at a time. */}
          {hasStoredShare && (
            <Callout tone="warning">This replaces the share already on this browser.</Callout>
          )}
          {failureText && <Callout tone="danger">{failureText}</Callout>}
          <Button type="submit" className="h-12 w-full text-lg" loading={busy}>
            Encrypt and keep
          </Button>
          <Button variant="ghost" className="h-11" onClick={() => setHandover(null)}>
            Cancel
          </Button>
        </form>
      ) : (
        <Card className="grid gap-3 p-4">
          <QrScanner
            onResult={readScannedShare}
            scanLabel="Scan share"
            pasteLabel="Paste the share"
            pastePlaceholder="Paste a share link"
          />
          {failureText && <Callout tone="danger">{failureText}</Callout>}
        </Card>
      )}
    </>
  );
}

/** `guardianName` is the name the patient gave this guardian, when they gave one. */
function ShareReceived({ guardianName }: { guardianName: GuardianHandover["name"] }) {
  return (
    <Card tone="success" className="flex items-center gap-3 p-4">
      <CircleCheck className="size-5 shrink-0 text-success" aria-hidden />
      <div className="min-w-0">
        <p className="text-lg text-fg">Share received</p>
        {guardianName && <p className="truncate text-sm text-fg-muted">Given to {guardianName}</p>}
      </div>
    </Card>
  );
}
