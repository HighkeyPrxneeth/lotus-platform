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
  const [params, setParams] = useSearchParams();
  const { hash, pathname } = useLocation();
  const navigate = useNavigate();
  const linked = hash.startsWith("#permit=") ? hash : null;
  const [adding, setAdding] = useState(params.has("add") || linked !== null);
  const [reporting, setReporting] = useState<Medicine | null>(null);

  const setOpen = (open: boolean) => {
    setAdding(open);
    if (open) return;
    // The fragment holds the permit secret, so it leaves the address bar and history once used.
    if (linked) void navigate(pathname, { replace: true });
    else if (params.has("add")) setParams({}, { replace: true });
  };

  return (
    <>
      <ScreenHeader
        title={t("medicinesTitle")}
        body={t("medicinesBody")}
        action={
          <Button onClick={() => setOpen(true)} leadingIcon={<Plus aria-hidden />}>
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
              onAddReceipt={() => setOpen(true)}
              onReport={() => setReporting(medicine)}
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
      <ImportSheet open={adding} onOpenChange={setOpen} linked={linked} />
      <ReportSheet medicine={reporting} onClose={() => setReporting(null)} />
    </>
  );
}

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
