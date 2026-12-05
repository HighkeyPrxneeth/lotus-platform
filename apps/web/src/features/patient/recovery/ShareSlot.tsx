// One of the two guardian share slots on the recovery screen: scan or paste a share, then see it
// accepted with the guardian's name. Text is translated.
import { CircleCheck, X } from "lucide-react";
import { useState } from "react";
import { Callout, Card, IconButton, QrScanner } from "@/design";
import { parseHandover, type GuardianHandover } from "@/lib/patient/credentials";
import { useT, useErrorText } from "../vault-context";

interface ShareSlotProps {
  /** 1 or 2, used in the labels. */
  number: number;
  value: GuardianHandover | null;
  onChange: (value: GuardianHandover | null) => void;
}

/** One guardian share, scanned or pasted. The share itself is never echoed on screen. */
export function ShareSlot({ number, value, onChange }: ShareSlotProps) {
  const t = useT();
  const errorText = useErrorText();
  const [failureText, setFailureText] = useState<string | null>(null);
  if (value)
    return (
      <Card tone="success" className="flex items-center gap-3 p-3.5" data-testid="share-accepted">
        <CircleCheck className="size-5 shrink-0 text-success" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-fg-muted">{t("recoveryShare", { number })}</p>
          <p className="truncate text-lg text-fg">
            {value.name
              ? t("recoveryShareAccepted", { name: value.name })
              : t("recoveryShareAcceptedPlain")}
          </p>
        </div>
        <IconButton
          label={t("recoveryRemove")}
          variant="ghost"
          onClick={() => onChange(null)}
          icon={<X aria-hidden />}
        />
      </Card>
    );
  return (
    <Card className="grid gap-3 p-4">
      <h2 className="text-base font-semibold text-fg">{t("recoveryShare", { number })}</h2>
      <QrScanner
        scanLabel={t("recoveryScan")}
        pasteLabel={`${t("recoveryPaste")} ${number}`}
        pastePlaceholder={t("recoveryPastePlaceholder")}
        stopLabel={t("scanStop")}
        submitLabel={t("scanUse")}
        cameraErrorLabel={t("scanCameraError")}
        cameraHttpsLabel={t("scanCameraHttps")}
        cameraBlockedLabel={t("scanCameraBlocked")}
        onResult={(text) => {
          try {
            onChange(parseHandover(text));
            setFailureText(null);
          } catch (failure) {
            setFailureText(errorText(failure));
          }
        }}
      />
      {failureText && <Callout tone="danger">{failureText}</Callout>}
    </Card>
  );
}
