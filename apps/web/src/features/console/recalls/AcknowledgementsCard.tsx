import { Card, CardBody, CardHeader } from "@/design";
import type { Recall } from "@/lib/api/types";
import { formatQuantity } from "@/lib/format";
import { recallActionNames } from "@/lib/roles";

const ACTIONS = [1, 2, 3] as const;

export function AcknowledgementsCard({ recall }: { recall: Recall }) {
  const largest = Math.max(...ACTIONS.map((action) => recall.actions[action]), 1);
  return (
    <Card>
      <CardHeader
        title="Acknowledgements by action"
        description={`${formatQuantity(recall.acks)} anonymous ${recall.acks === 1 ? "proof" : "proofs"} received`}
      />
      <CardBody>
        <ul className="grid gap-3">
          {ACTIONS.map((action) => {
            const count = recall.actions[action];
            return (
              <li key={action} className="grid gap-1">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-fg">{recallActionNames[action]}</span>
                  <span className="font-medium text-fg tabular-nums">{formatQuantity(count)}</span>
                </div>
                <div className="h-1.5 rounded-sm bg-surface-2" aria-hidden>
                  <div
                    className="h-full rounded-sm bg-accent"
                    style={{ width: `${(count / largest) * 100}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
        <p className="mt-4 border-t border-border pt-3 text-sm text-fg-muted">
          Each proof is accepted once per patient vault for this recall. These are counts, not a
          response rate: dispense records aren’t people, so no honest percentage exists.
        </p>
      </CardBody>
    </Card>
  );
}
