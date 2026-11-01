import { Button, Callout } from "@/design";
import { useT, useErrorText } from "../vault-context";
import type { SignalState } from "./use-signal";

export function SignalFailure({
  state,
  onResend,
}: {
  state: SignalState & { step: "failed" };
  onResend: () => void;
}) {
  const t = useT();
  const errorText = useErrorText();
  return (
    <Callout
      tone="danger"
      action={
        state.canResend ? (
          <Button variant="secondary" size="sm" onClick={onResend}>
            {t("retry")}
          </Button>
        ) : undefined
      }
    >
      {errorText(state.error)}
    </Callout>
  );
}
