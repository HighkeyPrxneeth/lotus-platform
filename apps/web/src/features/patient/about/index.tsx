// Settings > About: five short, translated points on how the app keeps the patient private (where
// the vault lives, how matching works, what a code and a proof reveal) and its limits.
import { Eye, Info, KeyRound, QrCode, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { Card } from "@/design";
import type { MessageKey } from "@/lib/i18n";
import { ScreenHeader } from "../ui";
import { useT } from "../vault-context";

const points: { icon: ReactNode; title: MessageKey; body: MessageKey }[] = [
  { icon: <KeyRound aria-hidden />, title: "aboutVaultTitle", body: "aboutVaultBody" },
  { icon: <Eye aria-hidden />, title: "aboutMatchTitle", body: "aboutMatchBody" },
  { icon: <QrCode aria-hidden />, title: "aboutCodeTitle", body: "aboutCodeBody" },
  { icon: <ShieldCheck aria-hidden />, title: "aboutProofTitle", body: "aboutProofBody" },
  { icon: <Info aria-hidden />, title: "aboutLimitsTitle", body: "aboutLimitsBody" },
];

export default function AboutScreen() {
  const t = useT();
  return (
    <>
      <ScreenHeader back="/patient/settings" title={t("aboutTitle")} />
      <Card className="divide-y divide-border">
        {points.map((point) => (
          <div key={point.title} className="flex gap-3 p-4">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-text [&_svg]:size-[18px]">
              {point.icon}
            </span>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold text-fg">{t(point.title)}</h2>
              <p className="mt-0.5 text-base text-fg-muted">{t(point.body)}</p>
            </div>
          </div>
        ))}
      </Card>
    </>
  );
}
