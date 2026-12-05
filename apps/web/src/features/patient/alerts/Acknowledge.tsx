// The response form inside a recall card: the patient says what they did (stopped, returned or
// asked a clinician) and the answer is sent anonymously, backed by a zero-knowledge proof built on
// this device. Text is translated.
import { CircleCheck, Hourglass, Info, ShieldAlert } from "lucide-react";
import { useCallback, useState } from "react";
import { Callout, cn } from "@/design";
import type { MessageKey } from "@/lib/i18n";
import { membership } from "@/lib/patient/proofs";
import { readiness, type AffectedRecall } from "@/lib/patient/recalls";
import { useRecallCheck } from "../recall-context";
import { BigButton } from "../ui";
import { useT, useVault, useWallet } from "../vault-context";
import { ProofProgress } from "./ProofProgress";
import { SignalFailure } from "./SignalFailure";
import { useSignal } from "./use-signal";

type Action = 1 | 2 | 3;

const actions: { value: Action; label: MessageKey }[] = [
  { value: 1, label: "ackStopped" },
  { value: 2, label: "ackReturned" },
  { value: 3, label: "ackConsulted" },
];

/**
 * A recall response: a real Groth16 proof (a short zero-knowledge proof that the sender owns one of
 * the lot's fills, without saying which) built here and sent through the anonymous relay, the API
 * route that submits it for the patient without cookies or any account.
 */
export function Acknowledge({ recall, records }: AffectedRecall) {
  const t = useT();
  const wallet = useWallet();
  const { update } = useVault();
  const { feed, refresh } = useRecallCheck();
  const [action, setAction] = useState<Action | null>(null);
  const [choiceMissing, setChoiceMissing] = useState(false);

  // Stores the answer in the vault. A "duplicate" means the ledger already had an answer from this
  // patient for this recall (its nullifier, a one-time tag per patient and recall, was used), so no
  // action is recorded.
  const recordAnswer = useCallback(
    async (result: { status: "accepted" | "duplicate" }) => {
      await update((current) => ({
        ...current,
        acknowledged: {
          ...current.acknowledged,
          [recall.id]: { action: result.status === "accepted" ? action : null, at: Date.now() },
        },
      }));
    },
    [action, recall.id, update],
  );
  const { state, run, resend, busy } = useSignal("ack", recordAnswer);
  const savedAnswer = wallet.acknowledged[recall.id];

  if (savedAnswer) return <AnsweredNotice action={savedAnswer.action} />;

  // Any one fill can back the proof, so a sealed one is preferred over a pending one.
  const record = records.find((entry) => entry.leafIndex !== undefined) ?? records[0]!;
  const status = feed ? readiness(record, feed) : null;
  if (status?.state === "sealing")
    return (
      <Callout tone="neutral" icon={<Hourglass aria-hidden />} title={t("responseSealingTitle")}>
        {t("responseSealingBody")}
      </Callout>
    );
  // Fewer fills than the anonymity floor (the smallest crowd a proof may hide in) would make the
  // sender too easy to guess, so the ledger refuses such proofs and the form is not offered.
  if (status?.state === "small")
    return (
      <Callout tone="neutral" icon={<ShieldAlert aria-hidden />} title={t("responseSmallTitle")}>
        {t("ackSmallBody", { floor: status.floor })}
      </Callout>
    );

  const submit = () => {
    if (!action) {
      setChoiceMissing(true);
      return;
    }
    void run(async (setStage) => {
      const latest = await refresh();
      // A plain Error with text already translated: useErrorText shows it as it is.
      if (!latest) throw new Error(t("noCheckBody"));
      setStage("proving");
      return membership(wallet, record, latest, "ack", action);
    });
  };

  return (
    <fieldset className="grid gap-2" disabled={busy}>
      <legend className="text-lg font-semibold text-fg">{t("ackTitle")}</legend>
      <p className="-mt-1 mb-1 text-base text-fg-muted">{t("ackBody")}</p>
      <ActionChoices
        recallId={recall.id}
        chosen={action}
        onChoose={(value) => {
          setAction(value);
          setChoiceMissing(false);
        }}
      />
      {choiceMissing && (
        <p className="text-sm text-danger-text" role="alert">
          {t("ackChoose")}
        </p>
      )}
      {state.step === "running" ? (
        <ProofProgress stage={state.stage} />
      ) : (
        <>
          {state.step === "failed" && <SignalFailure state={state} onResend={resend} />}
          <BigButton onClick={submit}>{t("ackSend")}</BigButton>
        </>
      )}
    </fieldset>
  );
}

/** Shown once this recall has an answer on record. */
function AnsweredNotice({ action }: { action: Action | null }) {
  const t = useT();
  const label = actions.find((item) => item.value === action)?.label;
  return label ? (
    <Callout tone="success" icon={<CircleCheck aria-hidden />} title={t("ackDone")}>
      {t("ackDoneAction", { action: t(label) })}
    </Callout>
  ) : (
    <Callout tone="neutral" icon={<Info aria-hidden />} title={t("ackDuplicate")}>
      {t("ackDuplicateBody")}
    </Callout>
  );
}

/** The three answers as large radio buttons, one group per recall. */
function ActionChoices({
  recallId,
  chosen,
  onChoose,
}: {
  recallId: string;
  chosen: Action | null;
  onChoose: (value: Action) => void;
}) {
  const t = useT();
  return actions.map((item) => (
    <label
      key={item.value}
      className={cn(
        "flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-2.5 text-lg transition-colors",
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
        chosen === item.value
          ? "border-accent bg-accent-soft text-fg"
          : "border-border bg-surface text-fg hover:bg-surface-2",
      )}
    >
      <input
        type="radio"
        name={`action-${recallId}`}
        className="size-4 accent-[var(--accent)]"
        checked={chosen === item.value}
        onChange={() => onChoose(item.value)}
      />
      {t(item.label)}
    </label>
  ));
}
