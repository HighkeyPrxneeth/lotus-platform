import { Button, Callout } from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useT } from "../vault-context";
import type { SignalState } from "./use-signal";

export function SignalFailure({
  state,
  onResend,
}: {
  state: SignalState & { step: "failed" };
  onResend: () => void;
}) {
  const t = useT();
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
      {errorMessage(state.error)}
    </Callout>
  );
}
