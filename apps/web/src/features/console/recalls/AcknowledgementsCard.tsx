// A recall's "Acknowledgements by action" card: how many anonymous acknowledgements each action
// received (stopped using it, returned it, consulted a doctor), each backed by a zero-knowledge
// proof.
import { Card, CardBody, CardHeader } from "@/design";
import type { Recall } from "@/lib/api/types";
import { formatQuantity } from "@/lib/format";
import { recallActionNames } from "@/lib/roles";

/** The action codes a patient can acknowledge with, in display order. */
const ACTIONS = [1, 2, 3] as const;

export function AcknowledgementsCard({ recall }: { recall: Recall }) {
  // Bars are scaled to the most common action. At least 1, so a recall with no acknowledgements
  // yet does not divide by zero.
  const largestCount = Math.max(...ACTIONS.map((action) => recall.actions[action]), 1);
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
                    style={{ width: `${(count / largestCount) * 100}%` }}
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
