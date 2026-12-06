// Settings > Backup: download an encrypted copy of the vault as a file, or bring one back in. The
// backup is locked with a key made from the patient secret, so restoring it on another device needs
// the guardians. Text is translated.
import { Archive, CircleCheck, Download, Upload } from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";
import { Link } from "react-router";
import { Button, Callout, Card, toast } from "@/design";
import { saveBlob } from "@/lib/download";
import { dateIn } from "@/lib/i18n";
import {
  backupStatus,
  exportBackup,
  importBackup,
  markBackedUp,
  parseBackup,
  saveVault,
  type BackupStatus,
} from "@/lib/patient/vault";
import { BigButton, ScreenHeader } from "../ui";
import { useT, useVault, useWallet, useErrorText } from "../vault-context";
import { StaleBackupNote } from "./StaleBackupNote";

function downloadJson(fileName: string, text: string) {
  saveBlob(new Blob([text], { type: "application/json" }), fileName);
}

export default function BackupScreen() {
  const t = useT();
  const errorText = useErrorText();
  const wallet = useWallet();
  const { language, transact } = useVault();
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [failureText, setFailureText] = useState<string | null>(null);
  const status = backupStatus(wallet);
  const lastBackupDate = wallet.backup ? dateIn(Math.floor(wallet.backup.at / 1000), language) : "";
  // What changed since the last backup, for example "Prescriptions: 1 · Codes: 2".
  const missingItems: string[] = [];
  if (status.missing.permits)
    missingItems.push(t("backupMissingPermits", { count: status.missing.permits }));
  if (status.missing.receipts)
    missingItems.push(t("backupMissingReceipts", { count: status.missing.receipts }));
  if (status.missing.codes)
    missingItems.push(t("backupMissingCodes", { count: status.missing.codes }));

  /** The mark is stored after the file is built, so "up to date" is never claimed early. */
  const save = async () => {
    setBusy(true);
    setFailureText(null);
    try {
      await transact(async (current) => {
        const backup = await exportBackup(current);
        downloadJson(
          `lotus-backup-${new Date(backup.at).toISOString().slice(0, 10)}.json`,
          JSON.stringify(backup),
        );
        const next = markBackedUp(current, backup.at);
        await saveVault(next);
        return [next, undefined];
      });
      toast.success(t("backupSaved"));
    } catch (failure) {
      setFailureText(errorText(failure));
    } finally {
      setBusy(false);
    }
  };

  const restore = async (event: ChangeEvent<HTMLInputElement>) => {
    const chosenFile = event.target.files?.[0];
    // Cleared at once, so choosing the same file again still fires a change.
    event.target.value = "";
    if (!chosenFile) return;
    setBusy(true);
    setFailureText(null);
    try {
      const backup = parseBackup(await chosenFile.text());
      await transact(async (current) => {
        const next = await importBackup(current, backup);
        await saveVault(next);
        return [next, undefined];
      });
      toast.success(t("backupImported"));
    } catch (failure) {
      setFailureText(errorText(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <ScreenHeader back="/patient/settings" title={t("backupTitle")} body={t("backupBody")} />
      <div className="grid gap-4">
        {!wallet.guardians && <NeedsGuardians />}
        <Card className="p-5">
          <BackupState
            status={status}
            lastBackupDate={lastBackupDate}
            missingItems={missingItems}
          />
          {failureText && (
            <Callout tone="danger" className="mt-4">
              {failureText}
            </Callout>
          )}
          <BigButton
            className="mt-5"
            onClick={save}
            loading={busy}
            disabled={!wallet.guardians}
            leadingIcon={<Download aria-hidden />}
          >
            {t("backupExport")}
          </BigButton>
          <Button
            variant="ghost"
            className="mt-2 h-11 w-full"
            onClick={() => fileInput.current?.click()}
            disabled={busy}
            leadingIcon={<Upload aria-hidden />}
          >
            {t("backupImport")}
          </Button>
          <p className="mt-1 text-center text-sm text-fg-subtle">{t("backupImportBody")}</p>
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            aria-label={t("backupImport")}
            className="sr-only"
            tabIndex={-1}
            onChange={restore}
          />
        </Card>
        <StaleBackupNote />
      </div>
    </>
  );
}

/** A backup can only be opened again with the guardians' help, so it waits until they exist. */
function NeedsGuardians() {
  const t = useT();
  return (
    <Callout
      tone="warning"
      action={
        <Button asChild variant="secondary" size="sm">
          <Link to="/patient/settings/guardians">{t("settingsGuardians")}</Link>
        </Button>
      }
    >
      {t("backupNeedsGuardians")}
    </Callout>
  );
}

/** Whether there is a backup, and whether it still holds everything in the vault. */
function BackupState({
  status,
  lastBackupDate,
  missingItems,
}: {
  status: BackupStatus;
  lastBackupDate: string;
  missingItems: string[];
}) {
  const t = useT();
  return (
    <div className="flex items-start gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-text [&_svg]:size-5">
        {status.state === "current" ? <CircleCheck aria-hidden /> : <Archive aria-hidden />}
      </span>
      <div className="min-w-0" data-testid="backup-status">
        <p className="text-lg text-fg">
          {status.state === "none" && t("backupStatusNone")}
          {status.state === "current" && t("backupStatusCurrent", { date: lastBackupDate })}
          {status.state === "behind" && t("backupStatusBehind", { date: lastBackupDate })}
        </p>
        {status.state === "behind" && (
          <p className="mt-0.5 text-sm text-fg-muted">{missingItems.join(" · ")}</p>
        )}
      </div>
    </div>
  );
}
