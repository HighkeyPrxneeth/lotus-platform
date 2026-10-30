import { CircleCheck, FileUp } from "lucide-react";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { Button, Callout, Card, Field, PasswordInput } from "@/design";
import { errorMessage } from "@/lib/api/client";
import { checkSharePair, type GuardianHandover } from "@/lib/credentials";
import { dateIn } from "@/lib/i18n";
import { MIN_PASSPHRASE_LENGTH } from "@/lib/sealed";
import { parseBackup, restoreBackup, type EncryptedBackup, type Wallet } from "@/lib/vault";
import { StaleBackupNote } from "../backup/StaleBackupNote";
import { PassphraseMeter } from "../gate/PassphraseMeter";
import { BigButton, ScreenHeader } from "../ui";
import { useT, useVault } from "../vault-context";
import { ShareSlot } from "./ShareSlot";

export default function RecoveryScreen() {
  const t = useT();
  const navigate = useNavigate();
  const { adopt, language, status } = useVault();
  const [first, setFirst] = useState<GuardianHandover | null>(null);
  const [second, setSecond] = useState<GuardianHandover | null>(null);
  const [backup, setBackup] = useState<EncryptedBackup | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [restored, setRestored] = useState<Wallet | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const chooseBackup = async (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    event.target.value = "";
    if (!chosen) return;
    try {
      setBackup(parseBackup(await chosen.text()));
      setError(null);
    } catch (failure) {
      setError(errorMessage(failure));
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!first || !second) return setError(t("recoveryNeedShares"));
    if (!backup) return setError(t("recoveryNeedBackup"));
    if (passphrase.length < MIN_PASSPHRASE_LENGTH) return setError(t("passphraseShort"));
    setBusy(true);
    try {
      checkSharePair(first, second);
      setRestored(await restoreBackup([first.share, second.share], backup, passphrase));
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  if (restored)
    return (
      <Card tone="success" className="p-6 text-center">
        <CircleCheck className="mx-auto size-12 text-success" aria-hidden />
        <h1 className="mt-3 text-2xl font-semibold tracking-tight text-fg">
          {t("recoveryDoneTitle")}
        </h1>
        <p className="mt-2 text-lg text-fg-muted">
          {t("recoveryDoneBody", {
            permits: restored.permits.length,
            receipts: restored.receipts.length,
            date: backup ? dateIn(Math.floor(backup.at / 1000), language) : "",
          })}
        </p>
        <p className="mt-2 text-base text-fg-muted">{t("recoveryDoneNext")}</p>
        <BigButton
          className="mt-5"
          onClick={() => {
            adopt(restored);
            navigate("/patient", { replace: true });
          }}
        >
          {t("recoveryDoneAction")}
        </BigButton>
      </Card>
    );

  return (
    <>
      <ScreenHeader
        back={status === "unlocked" ? "/patient/settings" : "/patient"}
        title={t("recoveryTitle")}
        body={t("recoveryBody")}
      />
      <div className="grid gap-3">
        <ShareSlot number={1} value={first} onChange={setFirst} />
        <ShareSlot number={2} value={second} onChange={setSecond} />
        <Card className="p-4">
          <h2 className="text-base font-semibold text-fg">{t("recoveryBackup")}</h2>
          {backup ? (
            <p className="mt-1 flex items-center gap-2 text-lg text-fg" data-testid="backup-chosen">
              <CircleCheck className="size-5 text-success" aria-hidden />
              {t("recoveryBackupFrom", { date: dateIn(Math.floor(backup.at / 1000), language) })}
            </p>
          ) : null}
          <Button
            variant="secondary"
            className="mt-3 h-11 w-full"
            onClick={() => file.current?.click()}
            leadingIcon={<FileUp aria-hidden />}
          >
            {t("recoveryBackupChoose")}
          </Button>
          <input
            ref={file}
            type="file"
            accept=".json,application/json"
            aria-label={t("recoveryBackup")}
            className="sr-only"
            tabIndex={-1}
            onChange={chooseBackup}
          />
        </Card>
        <StaleBackupNote />
      </div>
      <form onSubmit={submit} className="mt-3 grid gap-3" noValidate>
        <Card className="grid gap-3 p-4">
          <Field label={t("recoveryPassphrase")} hint={t("passphraseHint")}>
            <PasswordInput
              value={passphrase}
              onChange={(event) => setPassphrase(event.target.value)}
              autoComplete="new-password"
              className="h-12 text-lg"
            />
          </Field>
          <PassphraseMeter value={passphrase} />
        </Card>
        {status !== "absent" && <Callout tone="warning">{t("recoveryReplaces")}</Callout>}
        {error && <Callout tone="danger">{error}</Callout>}
        <BigButton type="submit" loading={busy}>
          {busy ? t("recoveryWorking") : t("recoveryAction")}
        </BigButton>
        {status !== "unlocked" && (
          <Button asChild variant="ghost" className="h-11">
            <Link to="/patient">{t("recoveryBackToUnlock")}</Link>
          </Button>
        )}
      </form>
    </>
  );
}
