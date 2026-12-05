/**
 * The list of fill checks under the counter's "Confirm" step, each with an icon and color for its
 * outcome. Screen readers hear the outcome as words too.
 */
import { CircleCheck, CircleDashed, CircleX, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/design";
import type { CheckState, FillCheck } from "./review";

/** How each check outcome looks; "ledger" rows are decided by the ledger at commit. */
const outcomeStyles: Record<CheckState, { icon: ReactNode; tone: string; label: string }> = {
  pass: { icon: <CircleCheck aria-hidden />, tone: "text-success", label: "Passed" },
  warn: { icon: <TriangleAlert aria-hidden />, tone: "text-warning", label: "Check" },
  fail: { icon: <CircleX aria-hidden />, tone: "text-danger", label: "Failed" },
  ledger: { icon: <CircleDashed aria-hidden />, tone: "text-fg-subtle", label: "At commit" },
};

export function ReviewChecks({ checks }: { checks: FillCheck[] }) {
  return (
    <ul className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2" aria-label="Fill checks">
      {checks.map((check) => {
        const outcome = outcomeStyles[check.state];
        return (
          <li key={check.id} data-check={check.id} data-state={check.state} className="flex gap-2">
            <span className={cn("mt-0.5 shrink-0 [&_svg]:size-4", outcome.tone)}>
              {outcome.icon}
            </span>
            <div className="min-w-0">
              <div className="text-sm font-medium text-fg">
                {check.label}
                <span className="sr-only">: {outcome.label}.</span>
              </div>
              <div className="text-sm text-fg-muted">{check.detail}</div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
