import { cn } from "@/design";

/** Severity 1–5 as ticks plus the number, so it never depends on color alone. */
export function SeverityMeter({ severity }: { severity: number }) {
  const high = severity >= 4;
  return (
    <span className="inline-flex items-center gap-2">
      <span className="inline-flex gap-0.5" aria-hidden>
        {[1, 2, 3, 4, 5].map((step) => (
          <span
            key={step}
            className={cn(
              "h-3 w-1 rounded-[1px]",
              step > severity ? "bg-surface-3" : high ? "bg-danger" : "bg-warning",
            )}
          />
        ))}
      </span>
      <span className="tabular-nums">{severity} of 5</span>
    </span>
  );
}
