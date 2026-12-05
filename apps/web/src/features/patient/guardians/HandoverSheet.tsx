// The sheet that hands one guardian their share: a QR code and a copyable link that opens the share
// in the guardian vault. Text is translated.
import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, copyText, QRCode, Sheet } from "@/design";
import { handoverFor, handoverLink } from "@/lib/patient/credentials";
import type { GuardianArrangement } from "@/lib/patient/vault";
import { BigButton, PhoneSheet } from "../ui";
import { useT } from "../vault-context";

interface HandoverSheetProps {
  arrangement: GuardianArrangement;
  /** The guardian to hand over to, by position; null keeps the sheet closed. */
  position: number | null;
  onClose: () => void;
  onHanded: (position: number) => void;
}

export function HandoverSheet({ arrangement, position, onClose, onHanded }: HandoverSheetProps) {
  const t = useT();
  const guardian = position === null ? null : arrangement.guardians[position];
  const [copied, setCopied] = useState(false);
  // Each guardian's sheet starts with the plain "Copy link" button.
  useEffect(() => setCopied(false), [position]);
  // A share restored from a backup is not on this device, so there is nothing to hand over.
  if (position === null || !guardian?.share) return null;
  const handoverUrl = handoverLink(handoverFor(arrangement, position), window.location.origin);
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <PhoneSheet
        title={t("handoverTitle", { name: guardian.name })}
        description={t("handoverBody")}
      >
        <div className="grid gap-3 p-4">
          <div className="flex justify-center">
            <QRCode value={handoverUrl} size={224} label={t("handoverQrLabel")} />
          </div>
          <p className="text-center text-sm text-fg-subtle">{t("handoverOpen")}</p>
          <Button
            variant="secondary"
            className="h-12 w-full text-lg"
            leadingIcon={copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            onClick={async () => setCopied(await copyText(handoverUrl))}
          >
            {copied ? t("copied") : t("handoverCopyLink")}
          </Button>
          <BigButton onClick={() => onHanded(position)}>{t("handoverDone")}</BigButton>
        </div>
      </PhoneSheet>
    </Sheet>
  );
}
