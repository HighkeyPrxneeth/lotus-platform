import { useCallback, useRef, useState } from "react";
import { haptic } from "@/design";
import { isApiError } from "@/lib/api/client";
import { submitSignal, type ProofKind, type SubmitResult } from "@/lib/patient/proofs";

export type SignalStage = "preparing" | "encrypting" | "proving" | "sending";

export type SignalState =
  | { step: "idle" }
  | { step: "running"; stage: SignalStage }
  | { step: "failed"; error: unknown; canResend: boolean };

type Build = (setStage: (stage: SignalStage) => void) => Promise<Record<string, unknown>>;

/**
 * Drives proving and submission. After a failed send the built payload is kept, so a retry reuses
 * its request id: if the first attempt did reach the ledger, nothing is recorded twice.
 */
export function useSignal(kind: ProofKind, onSettled: (result: SubmitResult) => Promise<void>) {
  const [state, setState] = useState<SignalState>({ step: "idle" });
  const pending = useRef<Record<string, unknown> | null>(null);

  const send = useCallback(
    async (payload: Record<string, unknown>) => {
      setState({ step: "running", stage: "sending" });
      try {
        const result = await submitSignal(kind, payload);
        pending.current = null;
        await onSettled(result);
        haptic("success");
        setState({ step: "idle" });
      } catch (error) {
        const canResend = isApiError(error) && error.retryable;
        if (!canResend) pending.current = null;
        haptic("error");
        setState({ step: "failed", error, canResend });
      }
    },
    [kind, onSettled],
  );

  const run = useCallback(
    async (build: Build) => {
      setState({ step: "running", stage: "preparing" });
      try {
        const payload = await build((stage) => {
          haptic("tick");
          setState({ step: "running", stage });
        });
        pending.current = payload;
        await send(payload);
      } catch (error) {
        haptic("error");
        setState({ step: "failed", error, canResend: false });
      }
    },
    [send],
  );

  const resend = useCallback(() => {
    if (pending.current) void send(pending.current);
  }, [send]);

  return { state, run, resend, busy: state.step === "running" };
}
