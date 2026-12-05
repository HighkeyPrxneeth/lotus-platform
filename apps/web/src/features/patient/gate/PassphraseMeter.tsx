// A strength hint shown under a new passphrase: four bars plus a translated word (short, fair,
// good, strong). Used when creating a vault and when recovering one.
import { cn } from "@/design";
import type { MessageKey } from "@/lib/i18n";
import { passphraseStrength, type PassphraseStrength } from "@/lib/patient/sealed";
import { useT } from "../vault-context";

const levels: Record<PassphraseStrength, { filled: number; color: string; label: MessageKey }> = {
  short: { filled: 1, color: "bg-danger", label: "strengthShort" },
  fair: { filled: 2, color: "bg-warning", label: "strengthFair" },
  good: { filled: 3, color: "bg-accent", label: "strengthGood" },
  strong: { filled: 4, color: "bg-success", label: "strengthStrong" },
};

/** The word carries the meaning; the bars only echo it. */
export function PassphraseMeter({ value }: { value: string }) {
  const t = useT();
  if (!value) return null;
  const level = levels[passphraseStrength(value)];
  return (
    <div className="flex items-center gap-3" aria-live="polite">
      <div className="flex flex-1 gap-1" aria-hidden>
        {[1, 2, 3, 4].map((bar) => (
          <span
            key={bar}
            className={cn(
              "h-1 flex-1 rounded-full transition-colors duration-150",
              bar <= level.filled ? level.color : "bg-surface-3",
            )}
          />
        ))}
      </div>
      <span className="text-sm text-fg-muted">
        {t("strengthLabel", { strength: t(level.label) })}
      </span>
    </div>
  );
}
