// The frame around every /patient screen. It opens the patient's private vault (the encrypted
// wallet kept on this device) and shows the unlock screen until the patient enters a passphrase.
import { Bell, Home, Lock, Pill, QrCode, Settings } from "lucide-react";
import type { ReactNode } from "react";
import { Link, Outlet, useLocation } from "react-router";
import { Button, Logo, Skeleton, ThemeToggle } from "@/design";
import { VaultGate } from "@/features/patient/gate";
import { RecallProvider, useRecallCheck } from "@/features/patient/recall-context";
import { VaultProvider, useT, useVault } from "@/features/patient/vault-context";
import { PhoneFrame, type FrameTab } from "../PhoneFrame";

/** Vault gate plus the phone frame. Screens below it can assume an unlocked wallet. */
export default function PatientShell() {
  return (
    <VaultProvider>
      <PatientStage />
    </VaultProvider>
  );
}

/** Picks what the patient sees: the app once unlocked, otherwise a tab-less frame. */
function PatientStage() {
  const { status } = useVault();
  const { pathname } = useLocation();
  const t = useT();
  if (status === "unlocked")
    return (
      <RecallProvider>
        <UnlockedFrame />
      </RecallProvider>
    );

  let screen: ReactNode;
  if (status === "loading") {
    screen = (
      <div className="grid gap-4" aria-busy="true">
        <Skeleton className="h-44 rounded-xl" />
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
      </div>
    );
  } else if (pathname.startsWith("/patient/recovery")) {
    // Recovery is how a patient who lost their passphrase or phone gets back in, so it must work
    // without unlocking.
    screen = <Outlet />;
  } else {
    screen = <VaultGate />;
  }
  return (
    <PhoneFrame
      tabsLabel={t("navLabel")}
      header={
        <>
          <Brand />
          <ThemeToggle />
        </>
      }
    >
      {screen}
    </PhoneFrame>
  );
}

/** The full patient app with its five tabs. The Alerts tab counts recalls not yet answered. */
function UnlockedFrame() {
  const t = useT();
  const { lock } = useVault();
  const { unanswered } = useRecallCheck();
  const tabs: FrameTab[] = [
    { to: "/patient", label: t("tabHome"), icon: <Home aria-hidden />, end: true },
    { to: "/patient/medicines", label: t("tabMedicines"), icon: <Pill aria-hidden /> },
    { to: "/patient/code", label: t("tabCode"), icon: <QrCode aria-hidden /> },
    {
      to: "/patient/alerts",
      label: t("tabAlerts"),
      icon: <Bell aria-hidden />,
      badge: unanswered.length,
    },
    { to: "/patient/settings", label: t("tabSettings"), icon: <Settings aria-hidden /> },
  ];
  return (
    <PhoneFrame
      tabs={tabs}
      tabsLabel={t("navLabel")}
      header={
        <>
          <Brand />
          <ThemeToggle />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => lock()}
            leadingIcon={<Lock aria-hidden />}
          >
            {t("lock")}
          </Button>
        </>
      }
    >
      <Outlet />
    </PhoneFrame>
  );
}

function Brand() {
  const t = useT();
  return (
    <Link to="/patient" aria-label={t("homeLink")} className="mr-auto rounded-md">
      <Logo />
    </Link>
  );
}
