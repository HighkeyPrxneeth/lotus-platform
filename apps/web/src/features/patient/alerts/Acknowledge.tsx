import { CircleCheck, Info } from "lucide-react";
import { useCallback, useState } from "react";
import { Callout, cn } from "@/design";
import type { MessageKey } from "@/lib/i18n";
import { membership } from "@/lib/patient/proofs";
import type { AffectedRecall } from "@/lib/patient/recalls";
import { useRecallCheck } from "../recall-context";
import { BigButton } from "../ui";
import { useT, useVault, useWallet } from "../vault-context";
import { ProofProgress } from "./ProofProgress";
import { SignalFailure } from "./SignalFailure";
import { useSignal } from "./use-signal";

const actions: { value: 1 | 2 | 3; label: MessageKey }[] = [
  { value: 1, label: "ackStopped" },
  { value: 2, label: "ackReturned" },
  { value: 3, label: "ackConsulted" },
];

/** A recall response: a real Groth16 proof built here, sent through the anonymous relay. */
export function Acknowledge({ recall, records }: AffectedRecall) {
  const t = useT();
  const wallet = useWallet();
  const { update } = useVault();
  const { refresh } = useRecallCheck();
  const [action, setAction] = useState<1 | 2 | 3 | null>(null);
  const [missing, setMissing] = useState(false);

  const settled = useCallback(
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
  const { state, run, resend, busy } = useSignal("ack", settled);
  const sent = wallet.acknowledged[recall.id];

  if (sent) {
    const label = actions.find((item) => item.value === sent.action)?.label;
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

  const submit = () => {
    if (!action) return setMissing(true);
    void run(async (setStage) => {
      const feed = await refresh();
      if (!feed) throw new Error(t("noCheckBody"));
      setStage("proving");
      return membership(wallet, records[0]!, feed, "ack", action);
    });
  };

  return (
    <fieldset className="grid gap-2" disabled={busy}>
      <legend className="text-lg font-semibold text-fg">{t("ackTitle")}</legend>
      <p className="-mt-1 mb-1 text-base text-fg-muted">{t("ackBody")}</p>
      {actions.map((item) => (
        <label
          key={item.value}
          className={cn(
            "flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-2.5 text-lg transition-colors",
            "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
            action === item.value
              ? "border-accent bg-accent-soft text-fg"
              : "border-border bg-surface text-fg hover:bg-surface-2",
          )}
        >
          <input
            type="radio"
            name={`action-${recall.id}`}
            className="size-4 accent-[var(--accent)]"
            checked={action === item.value}
            onChange={() => {
              setAction(item.value);
              setMissing(false);
            }}
          />
          {t(item.label)}
        </label>
      ))}
      {missing && (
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
