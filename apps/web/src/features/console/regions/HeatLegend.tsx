/**
 * The key under the regional heat grid: the shade scale from the smallest count that can be shown
 * to the largest, the hatching used for suppressed cells, and the look of an empty region.
 */
import { EyeOff } from "lucide-react";
import { formatQuantity } from "@/lib/format";
import { MIN_RELEASED } from "@/lib/console/regions";
import { hatch, heatFills } from "./HeatGrid";

export function HeatLegend({ largest }: { largest: number }) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-fg-muted">
      <div className="flex items-center gap-2">
        <span className="tabular-nums">{MIN_RELEASED}</span>
        <span className="flex gap-0.5" aria-hidden>
          {heatFills.map((fill) => (
            <span key={fill} className="h-3 w-6 rounded-[2px]" style={{ backgroundColor: fill }} />
          ))}
        </span>
        <span className="tabular-nums">{formatQuantity(largest)} dispense records</span>
      </div>
      <div className="flex items-center gap-2">
        <span
          className="flex h-4 w-6 items-center justify-center rounded-[2px] border border-dashed border-border-strong"
          style={{ backgroundImage: hatch }}
          aria-hidden
        />
        <EyeOff className="size-3.5" aria-hidden />
        &lt;5 suppressed
      </div>
      <div className="flex items-center gap-2">
        <span className="h-4 w-6 rounded-[2px] border border-border" aria-hidden />
        None recorded
      </div>
    </div>
  );
}
