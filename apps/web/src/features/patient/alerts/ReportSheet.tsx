// The side-effect report sheet for one medicine. The patient picks how bad it was and describes it;
// the description is encrypted on this device so only the safety authority can read it, and the
// report is sent anonymously with a zero-knowledge proof. Text is translated.
import { CircleCheck, Hourglass, ShieldAlert, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Callout, cn, Field, Sheet, Textarea } from "@/design";
import { dateIn, type MessageKey } from "@/lib/i18n";
import { encryptedReport, membership, type SubmitResult } from "@/lib/patient/proofs";
import { readiness, type Medicine } from "@/lib/patient/recalls";
import type { Wallet } from "@/lib/patient/vault";
import { useRecallCheck } from "../recall-context";
import { BigButton, PhoneSheet } from "../ui";
import { useT, useVault, useWallet } from "../vault-context";
import { ProofProgress } from "./ProofProgress";
import { SignalFailure } from "./SignalFailure";
import { useSignal } from "./use-signal";

const MAX_REPORT_LENGTH = 12_000;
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
        {/* The key gives each medicine a fresh form, so nothing typed carries over. */}
        {medicine && <ReportForm key={medicine.record.commitment} medicine={medicine} />}
      </PhoneSheet>
    </Sheet>
  );
}

function ReportForm({ medicine }: { medicine: Medicine }) {
  const t = useT();
  const wallet = useWallet();
  const { update } = useVault();
  const { feed, refresh } = useRecallCheck();
  const [severity, setSeverity] = useState(2);
  const [description, setDescription] = useState("");
  // The "please describe it" error stays hidden until the first submit.
  const [submitted, setSubmitted] = useState(false);
  const lotId = medicine.record.lotId;

  // Stores the outcome in the vault, one report per lot. A "duplicate" means the ledger already had
  // a report from this patient for this lot (its nullifier, a one-time tag per patient and lot, was
  // used), so no report id or severity is recorded.
  const recordReport = useCallback(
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
  const { state, run, resend, busy } = useSignal("report", recordReport);
  const savedReport = wallet.reported[lotId];

  // Once the report is on record the typed description is no longer needed in memory.
  useEffect(() => {
    if (savedReport) setDescription("");
  }, [savedReport]);

  if (savedReport) return <ReportedNotice report={savedReport} />;

  const status = feed ? readiness(medicine.record, feed) : null;
  if (status?.state === "sealing")
    return (
      <div className="p-4">
        <Callout tone="neutral" icon={<Hourglass aria-hidden />} title={t("responseSealingTitle")}>
          {t("responseSealingBody")}
        </Callout>
      </div>
    );
  // Fewer fills than the anonymity floor (the smallest crowd a proof may hide in) would make the
  // sender too easy to guess, so the ledger refuses such proofs and the form is not offered.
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
    const narrative = description.trim();
    if (!narrative) return;
    void run(async (setStage) => {
      const latest = await refresh();
      // A plain Error with text already translated: useErrorText shows it as it is.
      if (!latest) throw new Error(t("noCheckBody"));
      setStage("encrypting");
      const upload = await encryptedReport(narrative);
      setStage("proving");
      // The proof covers the uploaded file's digest (its fingerprint), so the text cannot later be
      // swapped for another.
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
      <SeverityChoices severity={severity} onChange={setSeverity} />
      <Field
        label={t("reportText")}
        hint={t("reportTextHint")}
        error={submitted && !description.trim() ? t("reportTextRequired") : undefined}
      >
        <Textarea
          rows={4}
          maxLength={MAX_REPORT_LENGTH}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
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

/** Shown once this lot has a report on record, with the day it was sent. */
function ReportedNotice({ report }: { report: Wallet["reported"][string] }) {
  const t = useT();
  const { language } = useVault();
  return (
    <div className="p-4">
      <Callout
        tone={report.id ? "success" : "neutral"}
        icon={<CircleCheck aria-hidden />}
        title={t(report.id ? "reportDone" : "reportDuplicate")}
      >
        {t(report.id ? "reportDoneBody" : "reportDuplicateBody")}{" "}
        {dateIn(Math.floor(report.at / 1000), language)}
      </Callout>
    </div>
  );
}

/** The five severity levels as large radio buttons, mildest first. */
function SeverityChoices({
  severity,
  onChange,
}: {
  severity: number;
  onChange: (value: number) => void;
}) {
  const t = useT();
  return (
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
              onChange={() => onChange(item.value)}
            />
            {t(item.label)}
          </label>
        ))}
      </div>
    </div>
  );
}
