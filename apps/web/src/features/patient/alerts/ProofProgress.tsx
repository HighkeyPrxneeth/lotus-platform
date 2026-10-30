import { useEffect, useState } from "react";
import { Spinner } from "@/design";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "../vault-context";
import type { SignalStage } from "./use-signal";

const labels: Record<SignalStage, MessageKey> = {
  preparing: "stagePreparing",
  encrypting: "stageEncrypting",
  proving: "stageProving",
  sending: "stageSending",
};

/** Says what is really happening right now. There is no fake percentage: snarkjs reports none. */
export function ProofProgress({ stage }: { stage: SignalStage }) {
  const t = useT();
  const [started] = useState(() => Date.now());
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [started]);
  return (
    <div className="rounded-lg border border-accent/30 bg-accent-soft px-4 py-3" role="status">
      <div className="flex items-center gap-2.5 text-base font-medium text-fg">
        <Spinner />
        <span className="min-w-0 flex-1">{t(labels[stage])}</span>
        <span className="text-sm font-normal text-fg-muted tabular-nums">
          {t("stageElapsed", { seconds })}
        </span>
      </div>
      <p className="mt-1 pl-6.5 text-sm text-fg-muted">{t("stageNote")}</p>
    </div>
  );
}
