import { Archive, CircleCheck, Download, Upload } from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";
import { Link } from "react-router";
import { Button, Callout, Card, toast } from "@/design";
import { dateIn } from "@/lib/i18n";
import {
  backupStatus,
  exportBackup,
  importBackup,
  markBackedUp,
  parseBackup,
  saveVault,
} from "@/lib/patient/vault";
import { BigButton, ScreenHeader } from "../ui";
import { useT, useVault, useWallet, useErrorText } from "../vault-context";
import { StaleBackupNote } from "./StaleBackupNote";

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export default function BackupScreen() {
  const t = useT();
  const errorText = useErrorText();
  const wallet = useWallet();
  const { language, transact } = useVault();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = backupStatus(wallet);
  const at = wallet.backup ? dateIn(Math.floor(wallet.backup.at / 1000), language) : "";
  const missing = [
    status.missing.permits && t("backupMissingPermits", { count: status.missing.permits }),
    status.missing.receipts && t("backupMissingReceipts", { count: status.missing.receipts }),
    status.missing.codes && t("backupMissingCodes", { count: status.missing.codes }),
  ].filter(Boolean);

  /** The mark is stored after the file is built, so "up to date" is never claimed early. */
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await transact(async (current) => {
        const backup = await exportBackup(current);
        download(
          `lotus-backup-${new Date(backup.at).toISOString().slice(0, 10)}.json`,
          JSON.stringify(backup),
        );
        const next = markBackedUp(current, backup.at);
        await saveVault(next);
        return [next, undefined];
      });
      toast.success(t("backupSaved"));
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  };

  const restore = async (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    event.target.value = "";
    if (!chosen) return;
    setBusy(true);
    setError(null);
    try {
      const backup = parseBackup(await chosen.text());
      await transact(async (current) => {
        const next = await importBackup(current, backup);
        await saveVault(next);
        return [next, undefined];
      });
      toast.success(t("backupImported"));
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <ScreenHeader back="/patient/settings" title={t("backupTitle")} body={t("backupBody")} />
      <div className="grid gap-4">
        {!wallet.guardians && (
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
        )}
        <Card className="p-5">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-text [&_svg]:size-5">
              {status.state === "current" ? <CircleCheck aria-hidden /> : <Archive aria-hidden />}
            </span>
            <div className="min-w-0" data-testid="backup-status">
              <p className="text-lg text-fg">
                {status.state === "none" && t("backupStatusNone")}
                {status.state === "current" && t("backupStatusCurrent", { date: at })}
                {status.state === "behind" && t("backupStatusBehind", { date: at })}
              </p>
              {status.state === "behind" && (
                <p className="mt-0.5 text-sm text-fg-muted">{missing.join(" · ")}</p>
              )}
            </div>
          </div>
          {error && (
            <Callout tone="danger" className="mt-4">
              {error}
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
            onClick={() => file.current?.click()}
            disabled={busy}
            leadingIcon={<Upload aria-hidden />}
          >
            {t("backupImport")}
          </Button>
          <p className="mt-1 text-center text-sm text-fg-subtle">{t("backupImportBody")}</p>
          <input
            ref={file}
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
