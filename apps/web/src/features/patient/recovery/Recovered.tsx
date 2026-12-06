// The screen right after a successful recovery: the backup's date, how many prescriptions and
// receipts came back, and what to do next. Text is translated.
import { CircleCheck } from "lucide-react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { Card } from "@/design";
import { dateIn } from "@/lib/i18n";
import { BigButton } from "../ui";
import { useT, useVault, useWallet } from "../vault-context";

/** Confirms what came back. Reached only straight after a restore. */
export default function RecoveredScreen() {
  const t = useT();
  const navigate = useNavigate();
  const wallet = useWallet();
  const { language } = useVault();
  // Recovery passes the backup's time in the navigation state; opening this address any other way
  // has no state, so it goes home.
  const backupAt = (useLocation().state as { backupAt?: number } | null)?.backupAt;
  if (!backupAt) return <Navigate to="/patient" replace />;
  return (
    <Card tone="success" className="p-6 text-center">
      <CircleCheck className="mx-auto size-12 text-success" aria-hidden />
      <h1 className="mt-3 text-2xl font-semibold tracking-tight text-fg">
        {t("recoveryDoneTitle")}
      </h1>
      <p className="mt-2 text-lg text-fg-muted">
        {t("recoveryDoneBody", { date: dateIn(Math.floor(backupAt / 1000), language) })}
      </p>
      <p className="mt-1 text-base text-fg-muted">
        {t("recoveryDoneCounts", {
          permits: wallet.permits.length,
          receipts: wallet.receipts.length,
        })}
      </p>
      <p className="mt-3 text-base text-fg-muted">{t("recoveryDoneNext")}</p>
      <BigButton className="mt-5" onClick={() => navigate("/patient", { replace: true })}>
        {t("recoveryDoneAction")}
      </BigButton>
    </Card>
  );
}
