import {
  Archive,
  Contrast,
  Info,
  Lock,
  Palette,
  RotateCcw,
  Type,
  Users,
  Vibrate,
} from "lucide-react";
import { useState } from "react";
import {
  Select,
  Switch,
  ThemeSegmented,
  cn,
  haptic,
  hapticsEnabled,
  setHapticsEnabled,
  useTheme,
} from "@/design";
import { LANGUAGES, type Language, type MessageKey } from "@/lib/i18n";
import { backupStatus } from "@/lib/patient/vault";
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
  const { contrast, setContrast } = useTheme();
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
        <div className="grid gap-2 px-4 py-3">
          <span className="flex items-center gap-2 text-lg text-fg">
            <Palette className="size-4 text-fg-subtle" aria-hidden />
            {t("settingsAppearance")}
          </span>
          <ThemeSegmented className="w-full" />
        </div>
        <div className="px-4 py-3">
          <Switch
            label={
              <span className="flex items-center gap-2 text-lg">
                <Contrast className="size-4 text-fg-subtle" aria-hidden />
                {t("settingsContrast")}
              </span>
            }
            description={t("settingsContrastBody")}
            checked={contrast}
            onCheckedChange={(on) => {
              haptic("selection");
              setContrast(on);
            }}
          />
        </div>
        <TextSizeRow />
        <HapticsRow />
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
          detail={
            backup === "current" ? (
              t(backupLabels[backup])
            ) : (
              <span className="text-warning-text">{t(backupLabels[backup])}</span>
            )
          }
          to="/patient/settings/backup"
        />
        <Row icon={<RotateCcw aria-hidden />} title={t("settingsRecover")} to="/patient/recovery" />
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
        <Row icon={<Info aria-hidden />} title={t("settingsAbout")} to="/patient/settings/about" />
      </RowGroup>
    </>
  );
}

function TextSizeRow() {
  const t = useT();
  const { textSize, setTextSize } = useTheme();
  const options = [
    { value: "default", label: t("textSizeDefault"), className: "text-sm" },
    { value: "large", label: t("textSizeLarge"), className: "text-lg" },
  ] as const;
  return (
    <div className="grid gap-2 px-4 py-3">
      <span id="text-size" className="flex items-center gap-2 text-lg text-fg">
        <Type className="size-4 text-fg-subtle" aria-hidden />
        {t("settingsTextSize")}
      </span>
      <div
        role="radiogroup"
        aria-labelledby="text-size"
        className="flex rounded-md bg-surface-2 p-1"
      >
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={textSize === option.value}
            onClick={() => {
              haptic("selection");
              setTextSize(option.value);
            }}
            className={cn(
              "h-9 flex-1 rounded-[8px] font-medium text-fg-muted transition-colors",
              option.className,
              textSize === option.value ? "bg-surface text-fg shadow-sm" : "hover:text-fg",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function HapticsRow() {
  const t = useT();
  const [on, setOn] = useState(hapticsEnabled);
  const supported = typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
  if (!supported) return null;
  return (
    <div className="px-4 py-3">
      <Switch
        label={
          <span className="flex items-center gap-2 text-lg">
            <Vibrate className="size-4 text-fg-subtle" aria-hidden />
            {t("settingsHaptics")}
          </span>
        }
        description={t("hapticsBody")}
        checked={on}
        onCheckedChange={(next) => {
          setHapticsEnabled(next);
          setOn(next);
          if (next) haptic("success");
        }}
      />
    </div>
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
