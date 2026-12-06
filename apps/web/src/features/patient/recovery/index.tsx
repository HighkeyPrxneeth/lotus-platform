// Recovery: restore a lost vault from two guardian shares and a backup file, protected by a new
// passphrase. It works from the locked screen too, and replaces any vault already on this device.
// Text is translated.
import { CircleCheck, FileUp } from "lucide-react";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { Button, Callout, Card, Field, PasswordInput } from "@/design";
import { checkSharePair, type GuardianHandover } from "@/lib/patient/credentials";
import { dateIn } from "@/lib/i18n";
import { MIN_PASSPHRASE_LENGTH } from "@/lib/patient/sealed";
import { parseBackup, restoreBackup, type EncryptedBackup } from "@/lib/patient/vault";
import { StaleBackupNote } from "../backup/StaleBackupNote";
import { PassphraseMeter } from "../gate/PassphraseMeter";
import { BigButton, ScreenHeader } from "../ui";
import { useT, useVault, useErrorText } from "../vault-context";
import { ShareSlot } from "./ShareSlot";

export default function RecoveryScreen() {
  const t = useT();
  const errorText = useErrorText();
  const navigate = useNavigate();
  const { adopt, language, status } = useVault();
  const [firstShare, setFirstShare] = useState<GuardianHandover | null>(null);
  const [secondShare, setSecondShare] = useState<GuardianHandover | null>(null);
  const [backup, setBackup] = useState<EncryptedBackup | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [failureText, setFailureText] = useState<string | null>(null);

  const chooseBackup = async (event: ChangeEvent<HTMLInputElement>) => {
    const chosenFile = event.target.files?.[0];
    // Cleared at once, so choosing the same file again still fires a change.
    event.target.value = "";
    if (!chosenFile) return;
    try {
      setBackup(parseBackup(await chosenFile.text()));
      setFailureText(null);
    } catch (failure) {
      setFailureText(errorText(failure));
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFailureText(null);
    if (!firstShare || !secondShare) {
      setFailureText(t("recoveryNeedShares"));
      return;
    }
    if (!backup) {
      setFailureText(t("recoveryNeedBackup"));
      return;
    }
    if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
      setFailureText(t("passphraseShort"));
      return;
    }
    setBusy(true);
    try {
      // The same share twice, or shares from two different guardian arrangements, cannot restore
      // the secret, so they are refused here with a clear message.
      checkSharePair(firstShare, secondShare);
      const wallet = await restoreBackup([firstShare.share, secondShare.share], backup, passphrase);
      // Adopted at once: the restored wallet must replace any open one before anything can save.
      adopt(wallet);
      navigate("/patient/recovered", { replace: true, state: { backupAt: backup.at } });
    } catch (failure) {
      setFailureText(errorText(failure));
      setBusy(false);
    }
  };

  return (
    <>
      <ScreenHeader
        back={status === "unlocked" ? "/patient/settings" : "/patient"}
        title={t("recoveryTitle")}
        body={t("recoveryBody")}
      />
      <div className="grid gap-3">
        <ShareSlot number={1} value={firstShare} onChange={setFirstShare} />
        <ShareSlot number={2} value={secondShare} onChange={setSecondShare} />
        <BackupPicker
          backupDate={backup ? dateIn(Math.floor(backup.at / 1000), language) : null}
          onFileChange={chooseBackup}
        />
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
        {failureText && <Callout tone="danger">{failureText}</Callout>}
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

/**
 * Picks the backup file. `backupDate` is the chosen backup's date, or null before one is chosen.
 */
function BackupPicker({
  backupDate,
  onFileChange,
}: {
  backupDate: string | null;
  onFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  const t = useT();
  const fileInput = useRef<HTMLInputElement>(null);
  return (
    <Card className="p-4">
      <h2 className="text-base font-semibold text-fg">{t("recoveryBackup")}</h2>
      {backupDate !== null ? (
        <p className="mt-1 flex items-center gap-2 text-lg text-fg" data-testid="backup-chosen">
          <CircleCheck className="size-5 text-success" aria-hidden />
          {t("recoveryBackupFrom", { date: backupDate })}
        </p>
      ) : null}
      <Button
        variant="secondary"
        className="mt-3 h-11 w-full"
        onClick={() => fileInput.current?.click()}
        leadingIcon={<FileUp aria-hidden />}
      >
        {t("recoveryBackupChoose")}
      </Button>
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        aria-label={t("recoveryBackup")}
        className="sr-only"
        tabIndex={-1}
        onChange={onFileChange}
      />
    </Card>
  );
}
