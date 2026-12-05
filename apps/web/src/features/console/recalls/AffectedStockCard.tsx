/**
 * A recall's "Affected stock" card: units dispensed versus not, and the number of dispense records
 * frozen when the recall was issued. Units and records measure different things, and neither
 * counts people.
 */
import { Card, CardBody, CardHeader } from "@/design";
import type { Lot, Recall } from "@/lib/api/types";
import { formatQuantity } from "@/lib/format";
import { affectedStock } from "@/lib/console/recall-records";

/** One labeled number with a hint underneath. */
function Figure({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-fg-muted">{label}</dt>
      <dd className="mt-0.5 text-xl font-semibold tracking-tight text-fg tabular-nums">{value}</dd>
      <dd className="mt-0.5 text-sm text-fg-subtle">{hint}</dd>
    </div>
  );
}

export function AffectedStockCard({ lot, recall }: { lot: Lot; recall: Recall }) {
  const stock = affectedStock(lot, recall);
  // Percent to one decimal place, worked out in bigint so very large quantities stay exact.
  const dispensedPercent =
    stock.registered > 0n ? Number((stock.dispensed * 1000n) / stock.registered) / 10 : 0;

  return (
    <Card>
      <CardHeader
        title="Affected stock"
        description="Units and dispense records measure different things. Neither counts people."
      />
      <CardBody>
        <dl className="grid gap-4 sm:grid-cols-3">
          <Figure
            label="Units dispensed"
            value={formatQuantity(stock.dispensed)}
            hint={`of ${formatQuantity(stock.registered)} registered`}
          />
          <Figure
            label="Units not dispensed"
            value={formatQuantity(stock.undispensed)}
            hint="In the chain, returned or lost"
          />
          <Figure
            label="Dispense records"
            value={formatQuantity(stock.records)}
            hint="Events frozen at recall"
          />
        </dl>
        <div
          className="mt-5 flex h-2 gap-0.5"
          role="img"
          aria-label={`${formatQuantity(stock.dispensed)} of ${formatQuantity(stock.registered)} registered units dispensed`}
        >
          {stock.dispensed > 0n && (
            <div className="rounded-l-sm bg-accent" style={{ width: `${dispensedPercent}%` }} />
          )}
          <div className="min-w-1 flex-1 rounded-r-sm bg-surface-3" />
        </div>
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-fg-muted">
          <li className="flex items-center gap-1.5">
            <span className="size-2 rounded-[2px] bg-accent" aria-hidden /> Dispensed units
          </li>
          <li className="flex items-center gap-1.5">
            <span className="size-2 rounded-[2px] bg-surface-3" aria-hidden /> Not dispensed units
          </li>
        </ul>
        <p className="mt-4 border-t border-border pt-3 text-sm text-fg-muted">
          One record is one dispense event. It can carry many units, and one patient can have
          several records. Where undispensed units sit is known to each custodian, not shown here.
        </p>
      </CardBody>
    </Card>
  );
}
