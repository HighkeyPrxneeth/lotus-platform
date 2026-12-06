// A short list of what restoring an out-of-date backup loses and what it still finds again: fills
// come back because they are found in the public feed. Text is translated.
import { CircleCheck, CircleMinus } from "lucide-react";
import { Card } from "@/design";
import { useT } from "../vault-context";

/** Shared by Backup and Recovery: exactly what an out-of-date backup can and can't bring back. */
export function StaleBackupNote() {
  const t = useT();
  return (
    <Card className="p-4">
      <h2 className="text-base font-semibold text-fg">{t("staleTitleInfo")}</h2>
      <ul className="mt-2 grid gap-2 text-base text-fg-muted [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0">
        <li className="flex gap-2">
          <CircleMinus className="text-warning" aria-hidden />
          {t("staleItemPermits")}
        </li>
        <li className="flex gap-2">
          <CircleMinus className="text-warning" aria-hidden />
          {t("staleItemReceipts")}
        </li>
        <li className="flex gap-2">
          <CircleMinus className="text-warning" aria-hidden />
          {t("staleItemResponses")}
        </li>
        <li className="flex gap-2">
          <CircleCheck className="text-success" aria-hidden />
          {t("staleItemFills")}
        </li>
      </ul>
    </Card>
  );
}
