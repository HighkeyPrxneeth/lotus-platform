// One recall that affects this patient: the medicine and lot, what to do and why (the regulator's
// own words), the response form and a link to report a side effect. Text is translated.
import { CircleAlert } from "lucide-react";
import { Badge, Button, Card, Callout } from "@/design";
import { dateIn, type MessageKey } from "@/lib/i18n";
import type { AffectedRecall } from "@/lib/patient/recalls";
import type { RecallClass } from "@/lib/api/types";
import { useT, useVault } from "../vault-context";
import { Acknowledge } from "./Acknowledge";

/** Recall class names; class 1 is the most serious. */
export const recallClasses: Record<RecallClass, MessageKey> = {
  1: "class1",
  2: "class2",
  3: "class3",
};

export function RecallCard({
  affected,
  onReport,
}: {
  affected: AffectedRecall;
  onReport: () => void;
}) {
  const t = useT();
  const { language } = useVault();
  const { recall, lot } = affected;
  return (
    <Card tone="danger" data-testid="recall">
      <div className="border-b border-border p-4">
        <Badge
          tone={recall.classification === 3 ? "warning" : "danger"}
          icon={<CircleAlert aria-hidden />}
        >
          {t(recallClasses[recall.classification])}
        </Badge>
        <h2 className="mt-2 text-xl font-semibold tracking-tight text-fg">
          {lot?.name ?? t("medicine")}
        </h2>
        <p className="mt-0.5 text-base text-fg-muted">
          <span className="font-mono text-sm">{t("lotLabel", { lot: lot?.lotNumber ?? "" })}</span>
          {" · "}
          {t("issuedOn", { date: dateIn(recall.issuedAt, language) })}
        </p>
      </div>
      <div className="grid gap-4 p-4">
        <Callout tone="danger" title={t("affectedTitle")}>
          {t("affectedBody")}
        </Callout>
        <div>
          <h3 className="text-sm font-medium text-fg-muted">{t("whatToDo")}</h3>
          <p className="mt-1 text-lg leading-snug whitespace-pre-line text-fg">
            {recall.instructions}
          </p>
        </div>
        <div>
          <h3 className="text-sm font-medium text-fg-muted">{t("whyLabel")}</h3>
          <p className="mt-1 text-base whitespace-pre-line text-fg">{recall.reason}</p>
          <p className="mt-1 text-sm text-fg-subtle">{t("officialText")}</p>
        </div>
        <Acknowledge {...affected} />
        <Button variant="ghost" className="h-11" onClick={onReport}>
          {t("reportSideEffect")}
        </Button>
      </div>
    </Card>
  );
}
