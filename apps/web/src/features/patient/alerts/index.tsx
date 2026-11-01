import { BellOff, CloudOff, Pill } from "lucide-react";
import { useState } from "react";
import { Callout, Card, EmptyState, StatusPill } from "@/design";
import { clockTime } from "@/lib/i18n";
import type { Medicine } from "@/lib/patient/recalls";
import { useRecallCheck } from "../recall-context";
import { Row, RowGroup, ScreenHeader } from "../ui";
import { useT, useVault, useWallet } from "../vault-context";
import { RecallCard } from "./RecallCard";
import { PublicNotices } from "./PublicNotices";
import { ReportSheet } from "./ReportSheet";

export default function AlertsScreen() {
  const t = useT();
  const wallet = useWallet();
  const { language } = useVault();
  const { affected, feed, medicines, notices, state, checkedAt } = useRecallCheck();
  const [reporting, setReporting] = useState<Medicine | null>(null);
  const lots = [
    ...new Map(medicines.map((medicine) => [medicine.record.lotId, medicine])).values(),
  ];

  return (
    <>
      <ScreenHeader title={t("alertsTitle")} body={t("alertsBody")} />
      {state === "stale" && checkedAt && (
        <Callout tone="warning" icon={<CloudOff aria-hidden />} className="mb-4">
          {t("alertsStale", { time: clockTime(checkedAt, language) })}
        </Callout>
      )}
      {affected.length ? (
        <div className="grid gap-4">
          {affected.map((item) => (
            <RecallCard
              key={item.recall.id}
              affected={item}
              onReport={() =>
                setReporting(medicines.find((m) => m.record.lotId === item.recall.lotId) ?? null)
              }
            />
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={<BellOff aria-hidden />}
            title={t("alertsEmptyTitle")}
            description={t("alertsEmptyBody")}
          />
        </Card>
      )}
      {feed && <PublicNotices recalls={notices} lots={feed.lots} />}
      {lots.length > 0 && (
        <RowGroup title={t("reportTitle")} className="mt-7">
          {lots.map((medicine) => (
            <Row
              key={medicine.record.lotId}
              icon={<Pill aria-hidden />}
              title={medicine.lot?.name ?? t("medicine")}
              detail={t("lotLabel", { lot: medicine.lot?.lotNumber ?? "" })}
              trailing={
                wallet.reported[medicine.record.lotId] ? (
                  <StatusPill tone="success">{t("reportDone")}</StatusPill>
                ) : undefined
              }
              onClick={() => setReporting(medicine)}
            />
          ))}
        </RowGroup>
      )}
      <ReportSheet medicine={reporting} onClose={() => setReporting(null)} />
    </>
  );
}
