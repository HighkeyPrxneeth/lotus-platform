// The counter code card in the Code tab: a QR code the pharmacist scans, with a countdown. It
// switches to a "recorded" card once the pharmacy's fill shows up in the public feed, and to an
// "expired" card when the countdown runs out. Text is translated.
import { CircleCheck, RefreshCw, TimerOff } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Button, Card, cn, QRCode, Textarea } from "@/design";
import { useRecallCheck } from "../recall-context";
import { BigButton } from "../ui";
import { useT, type ShownCode } from "../vault-context";

export const CODE_LIFETIME_MS = 3 * 60_000;
const FILL_POLL_MS = 5_000;

/** Milliseconds as a countdown, like "2:05", rounding up so it reaches 0:00 only at the end. */
function minutesAndSeconds(ms: number) {
  const seconds = Math.ceil(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Milliseconds left until `expiresAt`, ticking once a second and stopping at 0. */
function useRemainingMs(expiresAt: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return Math.max(expiresAt - now, 0);
}

interface CodeActionProps {
  onNew: () => void;
  busy: boolean;
}

export function ShownCodeCard({ shown, onNew, busy }: CodeActionProps & { shown: ShownCode }) {
  const { myFills, refresh } = useRecallCheck();
  const remainingMs = useRemainingMs(shown.expiresAt);
  // The code carries a commitment (the opaque value the pharmacy records instead of a name), so
  // the fill is recognized when one of this patient's fills has that same commitment.
  const fillRecorded = myFills.some((record) => record.commitment === shown.code.commitment);

  // The patient is standing at the counter, so the fill should show up within seconds.
  useEffect(() => {
    if (fillRecorded) return;
    const timer = setInterval(() => void refresh(), FILL_POLL_MS);
    return () => clearInterval(timer);
  }, [fillRecorded, refresh]);

  if (fillRecorded) return <CodeRecorded onNew={onNew} busy={busy} />;
  if (remainingMs === 0) return <CodeExpired onNew={onNew} busy={busy} />;
  return (
    <LiveCode
      codeText={JSON.stringify(shown.code)}
      remainingMs={remainingMs}
      onNew={onNew}
      busy={busy}
    />
  );
}

/** The pharmacy has recorded the fill: point the patient to saving the receipt. */
function CodeRecorded({ onNew, busy }: CodeActionProps) {
  const t = useT();
  return (
    <Card tone="success" className="p-6 text-center" data-testid="code-recorded">
      <CircleCheck className="mx-auto size-10 text-success" aria-hidden />
      <h2 className="mt-3 text-xl font-semibold text-fg">{t("codeRecordedTitle")}</h2>
      <p className="mt-1 text-base text-fg-muted">{t("codeRecordedBody")}</p>
      <Button asChild className="mt-4 h-12 w-full text-lg">
        <Link to="/patient/medicines?add=1">{t("codeToMedicines")}</Link>
      </Button>
      <Button variant="ghost" className="mt-2 h-11 w-full" onClick={onNew} loading={busy}>
        {t("codeNew")}
      </Button>
    </Card>
  );
}

function CodeExpired({ onNew, busy }: CodeActionProps) {
  const t = useT();
  return (
    <Card className="p-6 text-center">
      <TimerOff className="mx-auto size-10 text-fg-subtle" aria-hidden />
      <h2 className="mt-3 text-xl font-semibold text-fg">{t("codeExpiredTitle")}</h2>
      <p className="mt-1 text-base text-fg-muted">{t("codeExpiredBody")}</p>
      <BigButton className="mt-4" onClick={onNew} loading={busy}>
        {t("codeNew")}
      </BigButton>
    </Card>
  );
}

/** The QR code with its countdown and progress bar, plus the same code as text to copy. */
function LiveCode({
  codeText,
  remainingMs,
  onNew,
  busy,
}: CodeActionProps & { codeText: string; remainingMs: number }) {
  const t = useT();
  return (
    <Card className="p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold text-fg">{t("codeReady")}</h2>
        <span
          role="timer"
          className={cn(
            "text-base font-medium tabular-nums",
            remainingMs < 30_000 ? "text-warning-text" : "text-fg-muted",
          )}
        >
          {t("codeExpiresIn", { time: minutesAndSeconds(remainingMs) })}
        </span>
      </div>
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-3" aria-hidden>
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-1000 ease-linear"
          style={{ width: `${(remainingMs / CODE_LIFETIME_MS) * 100}%` }}
        />
      </div>
      <div className="mt-5 flex justify-center">
        <QRCode
          value={codeText}
          size={268}
          label={t("codeQrLabel")}
          enlargeLabel={t("codeEnlarge")}
          className="max-w-full"
        />
      </div>
      <Button
        variant="secondary"
        className="mt-5 h-12 w-full text-lg"
        onClick={onNew}
        loading={busy}
        leadingIcon={<RefreshCw aria-hidden />}
      >
        {t("codeNew")}
      </Button>
      <details className="group mt-3">
        <summary className="cursor-pointer rounded-md py-1 text-center text-sm text-fg-muted">
          {t("codeAsText")}
        </summary>
        <Textarea
          readOnly
          rows={5}
          aria-label={t("codeTextLabel")}
          value={codeText}
          className="mt-2 font-mono text-xs break-all"
        />
      </details>
    </Card>
  );
}
