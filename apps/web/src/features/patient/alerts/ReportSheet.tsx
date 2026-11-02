import { CircleCheck, Hourglass, ShieldAlert, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Callout, cn, Field, Sheet, Textarea } from "@/design";
import { dateIn, type MessageKey } from "@/lib/i18n";
import { encryptedReport, membership, type SubmitResult } from "@/lib/patient/proofs";
import { readiness, type Medicine } from "@/lib/patient/recalls";
import { useRecallCheck } from "../recall-context";
import { BigButton, PhoneSheet } from "../ui";
import { useT, useVault, useWallet } from "../vault-context";
import { ProofProgress } from "./ProofProgress";
import { SignalFailure } from "./SignalFailure";
import { useSignal } from "./use-signal";

const MAX_LENGTH = 12_000;
const severities: { value: number; label: MessageKey }[] = [
  { value: 1, label: "severity1" },
  { value: 2, label: "severity2" },
  { value: 3, label: "severity3" },
  { value: 4, label: "severity4" },
  { value: 5, label: "severity5" },
];

export function ReportSheet({
  medicine,
  onClose,
}: {
  medicine: Medicine | null;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <Sheet open={Boolean(medicine)} onOpenChange={(open) => !open && onClose()}>
      <PhoneSheet title={t("reportTitle")} description={medicine?.lot?.name ?? t("medicine")}>
        {medicine && <ReportForm key={medicine.record.commitment} medicine={medicine} />}
      </PhoneSheet>
    </Sheet>
  );
}

function ReportForm({ medicine }: { medicine: Medicine }) {
  const t = useT();
  const wallet = useWallet();
  const { language, update } = useVault();
  const { feed, refresh } = useRecallCheck();
  const [severity, setSeverity] = useState(2);
  const [text, setText] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const lotId = medicine.record.lotId;

  const settled = useCallback(
    async (result: SubmitResult) => {
      const accepted = result.status === "accepted";
      await update((current) => ({
        ...current,
        reported: {
          ...current.reported,
          [lotId]: {
            id: accepted ? String(result.result.reportId) : null,
            severity: accepted ? severity : null,
            at: Date.now(),
          },
        },
      }));
    },
    [lotId, severity, update],
  );
  const { state, run, resend, busy } = useSignal("report", settled);
  const sent = wallet.reported[lotId];

  useEffect(() => {
    if (sent) setText("");
  }, [sent]);

  if (sent)
    return (
      <div className="p-4">
        <Callout
          tone={sent.id ? "success" : "neutral"}
          icon={<CircleCheck aria-hidden />}
          title={t(sent.id ? "reportDone" : "reportDuplicate")}
        >
          {t(sent.id ? "reportDoneBody" : "reportDuplicateBody")}{" "}
          {dateIn(Math.floor(sent.at / 1000), language)}
        </Callout>
      </div>
    );

  const status = feed ? readiness(medicine.record, feed) : null;
  if (status?.state === "sealing")
    return (
      <div className="p-4">
        <Callout tone="neutral" icon={<Hourglass aria-hidden />} title={t("responseSealingTitle")}>
          {t("responseSealingBody")}
        </Callout>
      </div>
    );
  if (status?.state === "small")
    return (
      <div className="grid gap-4 p-4">
        <Callout tone="neutral" icon={<ShieldAlert aria-hidden />} title={t("responseSmallTitle")}>
          {t("reportSmallBody", { floor: status.floor })}
        </Callout>
        <p className="text-sm text-fg-subtle">{t("reportEmergency")}</p>
      </div>
    );

  const submit = () => {
    setSubmitted(true);
    const narrative = text.trim();
    if (!narrative) return;
    void run(async (setStage) => {
      const latest = await refresh();
      if (!latest) throw new Error(t("noCheckBody"));
      setStage("encrypting");
      const upload = await encryptedReport(narrative);
      setStage("proving");
      const proof = await membership(
        wallet,
        medicine.record,
        latest,
        "report",
        severity,
        upload.digest,
      );
      return { ...proof, documentId: upload.id };
    });
  };

  return (
    <fieldset disabled={busy} className="grid gap-4 p-4">
      <Callout tone="warning" icon={<TriangleAlert aria-hidden />}>
        {t("reportWarning")}
      </Callout>
      <div>
        <p className="mb-1.5 text-sm font-medium text-fg" id="severity-label">
          {t("severityLabel")}
        </p>
        <div role="radiogroup" aria-labelledby="severity-label" className="grid gap-1.5">
          {severities.map((item) => (
            <label
              key={item.value}
              className={cn(
                "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 text-base transition-colors",
                "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
                severity === item.value
                  ? "border-accent bg-accent-soft text-fg"
                  : "border-border bg-surface text-fg hover:bg-surface-2",
              )}
            >
              <input
                type="radio"
                name="severity"
                className="size-4 accent-[var(--accent)]"
                checked={severity === item.value}
                onChange={() => setSeverity(item.value)}
              />
              {t(item.label)}
            </label>
          ))}
        </div>
      </div>
      <Field
        label={t("reportText")}
        hint={t("reportTextHint")}
        error={submitted && !text.trim() ? t("reportTextRequired") : undefined}
      >
        <Textarea
          rows={4}
          maxLength={MAX_LENGTH}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </Field>
      <p className="text-sm text-fg-subtle">{t("reportEmergency")}</p>
      {state.step === "running" ? (
        <ProofProgress stage={state.stage} />
      ) : (
        <>
          {state.step === "failed" && <SignalFailure state={state} onResend={resend} />}
          <BigButton onClick={submit}>{t("reportSend")}</BigButton>
        </>
      )}
    </fieldset>
  );
}
