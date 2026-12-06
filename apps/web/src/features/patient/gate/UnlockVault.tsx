// The unlock screen for a returning patient: enter the passphrase to open the vault. It also links
// to recovery and offers "start over", and shows the newest public recall notices, which need no
// unlock because they say nothing about this patient. Text is translated.
import { Lock } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import {
  Button,
  Callout,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
  Field,
  PasswordInput,
} from "@/design";
import { MIN_PASSPHRASE_LENGTH } from "@/lib/patient/sealed";
import { LockedNotices } from "../alerts/PublicNotices";
import { BigButton } from "../ui";
import { useT, useVault, useErrorText } from "../vault-context";
import { CreateVault } from "./CreateVault";

export function UnlockVault() {
  const t = useT();
  const errorText = useErrorText();
  const { unlock, idleLocked } = useVault();
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [failureText, setFailureText] = useState<string | null>(null);
  // "Start over" swaps this screen for CreateVault. The old vault is only overwritten once a new
  // one is actually created, so backing out of the create screen loses nothing.
  const [startingOver, setStartingOver] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!passphrase) return;
    setBusy(true);
    setFailureText(null);
    try {
      await unlock(passphrase);
    } catch (failure) {
      setFailureText(errorText(failure));
      setBusy(false);
    }
  };

  if (startingOver) return <CreateVault onBack={() => setStartingOver(false)} />;

  return (
    <div className="flex min-h-[calc(100dvh-180px)] flex-col justify-center md:min-h-full">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-accent-soft text-accent-text [&_svg]:size-7">
        <Lock aria-hidden />
      </span>
      <h1 className="mt-6 text-3xl font-semibold tracking-tight text-fg">{t("unlockTitle")}</h1>
      <p className="mt-2 text-lg text-fg-muted">{idleLocked ? t("lockedIdle") : t("unlockBody")}</p>
      <form onSubmit={submit} className="mt-6 grid gap-4" noValidate>
        <Field label={t("passphrase")}>
          <PasswordInput
            value={passphrase}
            onChange={(event) => setPassphrase(event.target.value)}
            autoComplete="current-password"
            autoFocus
            minLength={MIN_PASSPHRASE_LENGTH}
            className="h-12 text-lg"
          />
        </Field>
        {failureText && <Callout tone="danger">{failureText}</Callout>}
        <BigButton type="submit" loading={busy} disabled={!passphrase}>
          {busy ? t("unlocking") : t("unlockAction")}
        </BigButton>
      </form>
      <div className="mt-5 grid justify-items-center gap-1">
        <Button variant="ghost" asChild>
          <Link to="/patient/recovery">{t("recoverLink")}</Link>
        </Button>
        <StartOverDialog onConfirm={() => setStartingOver(true)} />
      </div>
      <LockedNotices />
    </div>
  );
}

function StartOverDialog({ onConfirm }: { onConfirm: () => void }) {
  const t = useT();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost">{t("startOver")}</Button>
      </DialogTrigger>
      <DialogContent
        size="sm"
        title={t("startOverTitle")}
        description={t("startOverBody")}
        footer={
          <>
            <DialogClose asChild>
              <Button variant="secondary">{t("cancel")}</Button>
            </DialogClose>
            <Button variant="danger" onClick={onConfirm}>
              {t("startOverConfirm")}
            </Button>
          </>
        }
      />
    </Dialog>
  );
}
