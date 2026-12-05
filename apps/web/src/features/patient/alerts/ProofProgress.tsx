// The progress line shown while a recall response or side-effect report is being built and sent:
// the current step in words plus a seconds counter. Text is translated.
import { useEffect, useState } from "react";
import { Spinner } from "@/design";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "../vault-context";
import type { SignalStage } from "./use-signal";

const stageLabels: Record<SignalStage, MessageKey> = {
  preparing: "stagePreparing",
  encrypting: "stageEncrypting",
  proving: "stageProving",
  sending: "stageSending",
};

/**
 * Says what is really happening right now. There is no fake percentage: snarkjs (the library that
 * builds the proof) reports no progress.
 */
export function ProofProgress({ stage }: { stage: SignalStage }) {
  const t = useT();
  const [startedAt] = useState(() => Date.now());
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(
      () => setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, [startedAt]);
  return (
    <div className="rounded-lg border border-accent/30 bg-accent-soft px-4 py-3" role="status">
      <div className="flex items-center gap-2.5 text-base font-medium text-fg">
        <Spinner />
        <span className="min-w-0 flex-1">{t(stageLabels[stage])}</span>
        <span className="text-sm font-normal text-fg-muted tabular-nums">
          {t("stageElapsed", { seconds: elapsedSeconds })}
        </span>
      </div>
      <p className="mt-1 pl-6.5 text-sm text-fg-muted">{t("stageNote")}</p>
    </div>
  );
}
