import { Archive, Info, Lock, Palette, RotateCcw, Users } from "lucide-react";
import { useState } from "react";
import { Select, StatusPill, Switch, ThemeSegmented } from "@/design";
import { LANGUAGES, type Language, type MessageKey } from "@/lib/i18n";
import { backupStatus } from "@/lib/vault";
import { Row, RowGroup, ScreenHeader } from "../ui";
import { useT, useVault, useWallet } from "../vault-context";

const languageOptions = Object.entries(LANGUAGES).map(([value, label]) => ({ value, label }));

const backupLabels: Record<"none" | "current" | "behind", MessageKey> = {
  none: "backupNone",
  current: "backupCurrent",
  behind: "backupBehind",
};

export default function SettingsScreen() {
  const t = useT();
  const wallet = useWallet();
  const { language, setLanguage, lock } = useVault();
  const backup = backupStatus(wallet).state;
  return (
    <>
      <ScreenHeader title={t("settingsTitle")} />
      <RowGroup>
        <div className="flex min-h-14 items-center justify-between gap-3 px-4 py-2.5">
          <label htmlFor="language" className="text-lg text-fg">
            {t("settingsLanguage")}
          </label>
          <Select
            id="language"
            options={languageOptions}
            value={language}
            onValueChange={(value) => setLanguage(value as Language)}
            className="h-10 w-32"
          />
        </div>
        <div className="flex min-h-14 items-center justify-between gap-3 px-4 py-2.5">
          <span className="flex items-center gap-2 text-lg text-fg">
            <Palette className="size-4 text-fg-subtle" aria-hidden />
            {t("settingsAppearance")}
          </span>
          <ThemeSegmented />
        </div>
        <NotificationsRow />
      </RowGroup>
      <RowGroup title={t("settingsRecovery")}>
        <Row
          icon={<Users aria-hidden />}
          title={t("settingsGuardians")}
          detail={t(wallet.guardians ? "guardiansReady" : "guardiansNone")}
          to="/patient/settings/guardians"
        />
        <Row
          icon={<Archive aria-hidden />}
          title={t("settingsBackup")}
          detail={t(backupLabels[backup])}
          trailing={
            backup === "current" ? undefined : (
              <StatusPill tone="warning">{t(backupLabels[backup])}</StatusPill>
            )
          }
          to="/patient/settings/backup"
        />
        <Row
          icon={<RotateCcw aria-hidden />}
          title={t("settingsRecover")}
          to="/patient/recovery"
        />
      </RowGroup>
      <RowGroup title={t("settingsSecurity")}>
        <Row
          icon={<Lock aria-hidden />}
          title={t("lockNow")}
          detail={t("lockNowBody")}
          onClick={() => lock()}
        />
      </RowGroup>
      <RowGroup>
        <Row
          icon={<Info aria-hidden />}
          title={t("settingsAbout")}
          to="/patient/settings/about"
        />
      </RowGroup>
    </>
  );
}

function NotificationsRow() {
  const t = useT();
  const wallet = useWallet();
  const { update } = useVault();
  const supported = "Notification" in globalThis;
  const [permission, setPermission] = useState(() =>
    supported ? Notification.permission : "denied",
  );
  const change = async (enabled: boolean) => {
    let granted = permission;
    if (enabled && permission === "default") {
      granted = await Notification.requestPermission();
      setPermission(granted);
    }
    await update((current) => ({ ...current, notifications: enabled && granted === "granted" }));
  };
  const blocked = !supported || permission === "denied";
  return (
    <div className="px-4 py-3">
      <Switch
        label={<span className="text-lg">{t("settingsNotifications")}</span>}
        description={
          supported
            ? t(permission === "denied" ? "notificationsBlocked" : "notificationsBody")
            : t("notificationsUnsupported")
        }
        checked={wallet.notifications}
        disabled={blocked}
        onCheckedChange={(enabled) => void change(enabled)}
      />
    </div>
  );
}
