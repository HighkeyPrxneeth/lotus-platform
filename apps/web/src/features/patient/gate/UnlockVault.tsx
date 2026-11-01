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
  const [error, setError] = useState<string | null>(null);
  const [replacing, setReplacing] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!passphrase) return;
    setBusy(true);
    setError(null);
    try {
      await unlock(passphrase);
    } catch (failure) {
      setError(errorText(failure));
      setBusy(false);
    }
  };

  if (replacing) return <CreateVault onBack={() => setReplacing(false)} />;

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
        {error && <Callout tone="danger">{error}</Callout>}
        <BigButton type="submit" loading={busy} disabled={!passphrase}>
          {busy ? t("unlocking") : t("unlockAction")}
        </BigButton>
      </form>
      <div className="mt-5 grid justify-items-center gap-1">
        <Button variant="ghost" asChild>
          <Link to="/patient/recovery">{t("recoverLink")}</Link>
        </Button>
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
                <Button variant="danger" onClick={() => setReplacing(true)}>
                  {t("startOverConfirm")}
                </Button>
              </>
            }
          />
        </Dialog>
      </div>
      <LockedNotices />
    </div>
  );
}
