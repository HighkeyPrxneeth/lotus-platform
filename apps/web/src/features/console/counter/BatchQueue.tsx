import { Layers, Send, Trash2 } from "lucide-react";
import {
  Button,
  Callout,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Hash,
  IconButton,
  cn,
} from "@/design";
import type { Workspace } from "@/lib/api/types";
import { formatQuantity } from "@/lib/format";
import { lotById } from "@/lib/console/supply";
import type { QueuedFill } from "./review";

export interface BatchError {
  /** 1-based position in the queue, as the ledger reports it. */
  item: number | null;
  message: string;
}

export interface BatchQueueProps {
  workspace: Workspace;
  queue: QueuedFill[];
  error: BatchError | null;
  submitting: boolean;
  onRemove: (key: string) => void;
  onClear: () => void;
  onSubmit: () => void;
}

export function BatchQueue({
  workspace,
  queue,
  error,
  submitting,
  onRemove,
  onClear,
  onSubmit,
}: BatchQueueProps) {
  const failed = error?.item ? queue[error.item - 1] : undefined;
  const failedLot = failed && lotById(workspace, failed.lotId);
  return (
    <Card>
      <CardHeader
        title="Batch queue"
        description="Encrypted drafts. Nothing here is dispensed until the whole batch commits."
      />
      <CardBody className="grid gap-3">
        {queue.length === 0 ? (
          <EmptyState
            bordered
            className="py-6"
            icon={<Layers aria-hidden />}
            title="Queue is empty"
            description="Work through the steps and add each fill here."
          />
        ) : (
          <ol className="grid gap-1.5" aria-label="Queued fills">
            {queue.map((fill, index) => {
              const lot = lotById(workspace, fill.lotId);
              const bad = error?.item === index + 1;
              return (
                <li
                  key={fill.key}
                  data-failed={bad || undefined}
                  className={cn(
                    "flex items-center gap-2.5 rounded-md border px-2.5 py-2",
                    bad ? "border-danger/50 bg-danger-soft" : "border-border",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
                      bad ? "bg-danger-solid text-white" : "bg-surface-2 text-fg-muted",
                    )}
                  >
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-base font-medium text-fg">
                      {lot?.name ?? "Unknown lot"}
                    </div>
                    <div className="flex items-center gap-1.5 text-sm text-fg-subtle tabular-nums">
                      {formatQuantity(fill.quantity)} units ·
                      <Hash value={fill.permitId} label="Prescription id" head={6} tail={4} />
                    </div>
                  </div>
                  <IconButton
                    label={`Remove item ${index + 1}`}
                    size="sm"
                    icon={<Trash2 aria-hidden />}
                    disabled={submitting}
                    onClick={() => onRemove(fill.key)}
                  />
                </li>
              );
            })}
          </ol>
        )}
        {error && (
          <Callout
            tone="danger"
            title={error.item ? `Item ${error.item} stopped the batch` : "The batch failed"}
          >
            {failedLot ? `${failedLot.name}, lot ${failedLot.lotNumber}: ` : ""}
            {error.message} Nothing was recorded. Fix or remove it, then submit again.
          </Callout>
        )}
        {queue.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <Button
              className="flex-1"
              loading={submitting}
              leadingIcon={<Send aria-hidden />}
              onClick={onSubmit}
            >
              {submitting ? "Committing…" : `Submit ${queue.length} as one batch`}
            </Button>
            <Button variant="ghost" disabled={submitting} onClick={onClear}>
              Clear
            </Button>
          </div>
        )}
        <p className="text-sm text-fg-subtle">
          All or nothing: if one item fails, no stock moves and no code is spent.
        </p>
      </CardBody>
    </Card>
  );
}
