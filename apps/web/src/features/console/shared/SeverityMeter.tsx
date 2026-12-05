/** A side-effect report's severity, shown as five ticks and "N of 5". */
import { cn } from "@/design";

/** Ticks up to the severity are filled: red for severity 4 or 5, amber below that. */
function tickColor(step: number, severity: number) {
  if (step > severity) return "bg-surface-3";
  return severity >= 4 ? "bg-danger" : "bg-warning";
}

/** Severity 1–5 as ticks plus the number, so it never depends on color alone. */
export function SeverityMeter({ severity }: { severity: number }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="inline-flex gap-0.5" aria-hidden>
        {[1, 2, 3, 4, 5].map((step) => (
          <span key={step} className={cn("h-3 w-1 rounded-[1px]", tickColor(step, severity))} />
        ))}
      </span>
      <span className="tabular-nums">{severity} of 5</span>
    </span>
  );
}
