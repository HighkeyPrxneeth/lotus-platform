/**
 * The Replay lab's result: dispense records a whole-product recall would have touched, next to
 * those the exact-lot recall touched, and how many records the narrower scope spared.
 */
import { Scale } from "lucide-react";
import { Card, CardBody, CardHeader, EmptyState } from "@/design";
import type { ReplayResult } from "@/lib/api/types";
import { formatQuantity } from "@/lib/format";

/** One labeled bar, its length relative to the larger of the two counts. */
function Bar({
  label,
  hint,
  value,
  largest,
  emphasis,
}: {
  label: string;
  hint: string;
  value: number;
  largest: number;
  emphasis?: boolean;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-medium text-fg">{label}</span>
        <span className="text-xl font-semibold tracking-tight text-fg tabular-nums">
          {formatQuantity(value)}
        </span>
      </div>
      <div className="mt-1.5 h-2 rounded-sm bg-surface-2" aria-hidden>
        <div
          className={emphasis ? "h-full rounded-sm bg-accent" : "h-full rounded-sm bg-fg-subtle"}
          style={{ width: `${largest ? (value / largest) * 100 : 0}%` }}
        />
      </div>
      <p className="mt-1 text-sm text-fg-subtle">{hint}</p>
    </div>
  );
}

export function ReplayComparison({ result }: { result: ReplayResult | null }) {
  if (!result)
    return (
      <Card>
        <EmptyState
          icon={<Scale aria-hidden />}
          title="The comparison appears here"
          description="A replay recalls only lots the notice names exactly. It then shows how many dispense records a whole-product recall would have touched."
        />
      </Card>
    );
  const largest = Math.max(result.productRecords, result.exactRecords);
  const sparedRecords = result.productRecords - result.exactRecords;
  return (
    <Card>
      <CardHeader
        title="Product code vs exact lot"
        description="Sandbox result, in dispense records. Records count events, not people."
      />
      <CardBody className="grid gap-5">
        <Bar
          label="Same product code"
          hint="Every staged lot of the product"
          value={result.productRecords}
          largest={largest}
        />
        <Bar
          label="Exact lots"
          hint={`${result.matchedLots} ${result.matchedLots === 1 ? "lot" : "lots"} named by the notice`}
          value={result.exactRecords}
          largest={largest}
          emphasis
        />
        <p className="border-t border-border pt-3 text-fg-muted">
          Lot-level scope left {formatQuantity(sparedRecords)} dispense{" "}
          {sparedRecords === 1 ? "record" : "records"} out of the recall.{" "}
          {result.recalled.length === 0 &&
            "These lots were already recalled, so nothing new was issued."}
        </p>
      </CardBody>
    </Card>
  );
}
