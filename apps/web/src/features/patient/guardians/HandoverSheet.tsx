import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, copyText, QRCode, Sheet } from "@/design";
import { handoverFor, handoverLink } from "@/lib/patient/credentials";
import type { GuardianArrangement } from "@/lib/patient/vault";
import { BigButton, PhoneSheet } from "../ui";
import { useT } from "../vault-context";

interface HandoverSheetProps {
  arrangement: GuardianArrangement;
  position: number | null;
  onClose: () => void;
  onHanded: (position: number) => void;
}

export function HandoverSheet({ arrangement, position, onClose, onHanded }: HandoverSheetProps) {
  const t = useT();
  const guardian = position === null ? null : arrangement.guardians[position];
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [position]);
  if (position === null || !guardian?.share) return null;
  const link = handoverLink(handoverFor(arrangement, position), window.location.origin);
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <PhoneSheet
        title={t("handoverTitle", { name: guardian.name })}
        description={t("handoverBody")}
      >
        <div className="grid gap-3 p-4">
          <div className="flex justify-center">
            <QRCode value={link} size={224} label={t("handoverQrLabel")} />
          </div>
          <p className="text-center text-sm text-fg-subtle">{t("handoverOpen")}</p>
          <Button
            variant="secondary"
            className="h-12 w-full text-lg"
            leadingIcon={copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            onClick={async () => setCopied(await copyText(link))}
          >
            {copied ? t("copied") : t("handoverCopyLink")}
          </Button>
          <BigButton onClick={() => onHanded(position)}>{t("handoverDone")}</BigButton>
        </div>
      </PhoneSheet>
    </Sheet>
  );
}
