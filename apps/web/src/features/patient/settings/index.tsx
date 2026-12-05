// The Settings tab: language and display options, notifications, guardians and backup, locking the
// vault, and the About page. Text is translated.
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
import { languageOptions, type Language, type MessageKey } from "@/lib/i18n";
import { backupStatus } from "@/lib/patient/vault";
import { Row, RowGroup, ScreenHeader } from "../ui";
import { useT, useVault, useWallet } from "../vault-context";

const backupLabels: Record<"none" | "current" | "behind", MessageKey> = {
  none: "backupNone",
  current: "backupCurrent",
  behind: "backupBehind",
};

export default function SettingsScreen() {
  const t = useT();
  const wallet = useWallet();
  const { lock } = useVault();
  const backupState = backupStatus(wallet).state;
  const backupLabel = t(backupLabels[backupState]);
  return (
    <>
      <ScreenHeader title={t("settingsTitle")} />
      <RowGroup>
        <LanguageRow />
        <AppearanceRow />
        <ContrastRow />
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
          // Anything but an up-to-date backup is shown in the warning color.
          detail={
            backupState === "current" ? (
              backupLabel
            ) : (
              <span className="text-warning-text">{backupLabel}</span>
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

function LanguageRow() {
  const t = useT();
  const { language, setLanguage } = useVault();
  return (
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
  );
}

/** Light, dark or follow the device. */
function AppearanceRow() {
  const t = useT();
  return (
    <div className="grid gap-2 px-4 py-3">
      <span className="flex items-center gap-2 text-lg text-fg">
        <Palette className="size-4 text-fg-subtle" aria-hidden />
        {t("settingsAppearance")}
      </span>
      <ThemeSegmented className="w-full" />
    </div>
  );
}

function ContrastRow() {
  const t = useT();
  const { contrast, setContrast } = useTheme();
  return (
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
  );
}

/** Two sizes, each button drawn in the size it picks. */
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

/** Vibration on taps. Hidden on browsers that cannot vibrate at all. */
function HapticsRow() {
  const t = useT();
  const [enabled, setEnabled] = useState(hapticsEnabled);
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
        checked={enabled}
        onCheckedChange={(next) => {
          setHapticsEnabled(next);
          setEnabled(next);
          // A short buzz right away shows what was just turned on.
          if (next) haptic("success");
        }}
      />
    </div>
  );
}

/**
 * Recall notifications. The browser asks for permission the first time they are turned on; the
 * choice is saved in the vault as on only when permission was granted.
 */
function NotificationsRow() {
  const t = useT();
  const wallet = useWallet();
  const { update } = useVault();
  const supported = "Notification" in globalThis;
  const [permission, setPermission] = useState(() =>
    supported ? Notification.permission : "denied",
  );
  const setNotifications = async (enabled: boolean) => {
    let latestPermission = permission;
    if (enabled && permission === "default") {
      latestPermission = await Notification.requestPermission();
      setPermission(latestPermission);
    }
    await update((current) => ({
      ...current,
      notifications: enabled && latestPermission === "granted",
    }));
  };
  const blocked = !supported || permission === "denied";
  let descriptionKey: MessageKey;
  if (!supported) descriptionKey = "notificationsUnsupported";
  else if (permission === "denied") descriptionKey = "notificationsBlocked";
  else descriptionKey = "notificationsBody";
  return (
    <div className="px-4 py-3">
      <Switch
        label={<span className="text-lg">{t("settingsNotifications")}</span>}
        description={t(descriptionKey)}
        checked={wallet.notifications}
        disabled={blocked}
        onCheckedChange={(enabled) => void setNotifications(enabled)}
      />
    </div>
  );
}
