// The Medicines tab: every medicine this patient received (found in the public feed), each with
// its receipt status and actions, and the saved prescriptions below. The "Add" sheet opens from
// here, also straight from a private prescription link. Text is translated.
import { CircleAlert, FileText, Pill, Plus, QrCode, ReceiptText } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { Button, Card, EmptyState, StatusPill } from "@/design";
import { isExpired } from "@/lib/format";
import { dateIn } from "@/lib/i18n";
import type { Medicine } from "@/lib/patient/recalls";
import type { VaultPermit } from "@/lib/patient/vault";
import { ReportSheet } from "../alerts/ReportSheet";
import { useRecallCheck } from "../recall-context";
import { Row, RowGroup, ScreenHeader } from "../ui";
import { useT, useVault, useWallet } from "../vault-context";
import { ImportSheet } from "./ImportSheet";

export default function MedicinesScreen() {
  const t = useT();
  const wallet = useWallet();
  const { medicines } = useRecallCheck();
  const [searchParams, setSearchParams] = useSearchParams();
  const { hash, pathname } = useLocation();
  const navigate = useNavigate();
  const permitLink = hash.startsWith("#permit=") ? hash : null;
  // Opens at once for ?add=1 (links from other tabs) or a prescription link.
  const [importOpen, setImportOpen] = useState(searchParams.has("add") || permitLink !== null);
  const [reportingMedicine, setReportingMedicine] = useState<Medicine | null>(null);

  /**
   * Opens or closes the add-prescription sheet. Closing it also clears the link that opened it
   * (`#permit=` or `?add=1`) from the address bar.
   */
  const openOrCloseImport = (open: boolean) => {
    setImportOpen(open);
    if (open) return;
    // The fragment holds the permit secret, so it leaves the address bar and history once used.
    if (permitLink) void navigate(pathname, { replace: true });
    else if (searchParams.has("add")) setSearchParams({}, { replace: true });
  };

  return (
    <>
      <ScreenHeader
        title={t("medicinesTitle")}
        body={t("medicinesBody")}
        action={
          <Button onClick={() => openOrCloseImport(true)} leadingIcon={<Plus aria-hidden />}>
            {t("add")}
          </Button>
        }
      />
      {medicines.length > 0 ? (
        <section aria-label={t("received")} className="grid gap-3">
          {medicines.map((medicine) => (
            <MedicineCard
              key={medicine.record.commitment}
              medicine={medicine}
              onAddReceipt={() => openOrCloseImport(true)}
              onReport={() => setReportingMedicine(medicine)}
            />
          ))}
        </section>
      ) : (
        <Card>
          <EmptyState
            icon={<Pill aria-hidden />}
            title={t("noReceivedTitle")}
            description={t("noReceivedBody")}
          />
        </Card>
      )}
      <RowGroup title={t("prescriptions")} className="mt-7">
        {wallet.permits.length ? (
          wallet.permits.map((permit) => <PermitRow key={permit.id} permit={permit} />)
        ) : (
          <Row
            icon={<FileText aria-hidden />}
            title={t("noPrescriptionsTitle")}
            detail={t("noPrescriptionsBody")}
          />
        )}
      </RowGroup>
      <ImportSheet open={importOpen} onOpenChange={openOrCloseImport} linked={permitLink} />
      <ReportSheet medicine={reportingMedicine} onClose={() => setReportingMedicine(null)} />
    </>
  );
}

/** One received medicine: name, lot, receipt status, and buttons for what can be done next. */
function MedicineCard({
  medicine: { lot, receipt, recall, record },
  onAddReceipt,
  onReport,
}: {
  medicine: Medicine;
  onAddReceipt: () => void;
  onReport: () => void;
}) {
  const t = useT();
  const { language } = useVault();
  return (
    <Card tone={recall ? "danger" : "default"} data-testid="medicine">
      <div className="flex items-start gap-3 p-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-text [&_svg]:size-5">
          <Pill aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h2 className="text-lg font-semibold text-fg">{lot?.name ?? t("medicine")}</h2>
            {recall ? (
              <StatusPill tone="danger" icon={<CircleAlert aria-hidden />}>
                {t("statusRecalled")}
              </StatusPill>
            ) : (
              <StatusPill tone={receipt ? "success" : "neutral"}>
                {receipt ? t("statusVerified") : t("statusRecorded")}
              </StatusPill>
            )}
          </div>
          <p className="mt-0.5 text-base text-fg-muted">
            <span className="font-mono text-sm">
              {t("lotLabel", { lot: lot?.lotNumber ?? "" })}
            </span>
            {lot && ` · ${lot.namespace} ${lot.code}`}
          </p>
          <p className="mt-0.5 text-sm text-fg-subtle">
            {receipt
              ? [
                  t("receivedOn", { date: dateIn(receipt.at, language) }),
                  t("unitsLabel", { count: receipt.quantity }),
                ].join(" · ")
              : t("receivedNoDate")}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 border-t border-border px-4 py-2.5">
        {recall && (
          <Button asChild variant="danger" size="sm" className="h-9">
            <Link to="/patient/alerts">{t("reviewRecall")}</Link>
          </Button>
        )}
        {!receipt && (
          <Button
            variant="secondary"
            size="sm"
            className="h-9"
            onClick={onAddReceipt}
            leadingIcon={<ReceiptText aria-hidden />}
          >
            {t("addReceipt")}
          </Button>
        )}
        <Button variant="ghost" size="sm" className="h-9" onClick={onReport}>
          {t("reportSideEffect")}
        </Button>
      </div>
    </Card>
  );
}

/** A saved prescription; a valid one links to the Code tab to show its counter code. */
function PermitRow({ permit }: { permit: VaultPermit }) {
  const t = useT();
  const { language } = useVault();
  const { feed } = useRecallCheck();
  const expired = isExpired(permit.expiry);
  const name = feed?.lots.find(
    (lot) => lot.code === permit.code && lot.namespace === permit.namespace,
  )?.name;
  return (
    <Row
      icon={<FileText aria-hidden />}
      title={name ?? `${permit.namespace} ${permit.code}`}
      detail={[
        t("unitsLabel", { count: permit.quantity }),
        t(expired ? "expiredOn" : "expiresOn", { date: dateIn(permit.expiry, language) }),
      ].join(" · ")}
      trailing={
        expired ? (
          <StatusPill tone="neutral">{t("statusExpired")}</StatusPill>
        ) : (
          <span className="flex items-center gap-1 text-sm font-medium text-accent-text [&_svg]:size-4">
            <QrCode aria-hidden />
            {t("showCode")}
          </span>
        )
      }
      to={expired ? undefined : `/patient/code?permit=${encodeURIComponent(permit.id)}`}
    />
  );
}
