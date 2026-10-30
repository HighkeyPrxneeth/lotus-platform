import { Bell, Home, Lock, Pill, QrCode, Settings } from "lucide-react";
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
      {status === "loading" ? (
        <div className="grid gap-4" aria-busy="true">
          <Skeleton className="h-44 rounded-xl" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ) : pathname.startsWith("/patient/recovery") ? (
        <Outlet />
      ) : (
        <VaultGate />
      )}
    </PhoneFrame>
  );
}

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
