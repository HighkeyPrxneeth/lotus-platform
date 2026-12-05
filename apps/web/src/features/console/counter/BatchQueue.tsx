/**
 * The pharmacy counter's batch queue card: the fills waiting to be committed together, a button
 * to submit them as one all-or-nothing batch, and which item stopped the batch if it failed.
 */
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

interface BatchQueueProps {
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
  const failedFill = error?.item ? queue[error.item - 1] : undefined;
  const failedLot = failedFill && lotById(workspace, failedFill.lotId);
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
            {queue.map((fill, index) => (
              <QueuedFillRow
                key={fill.key}
                workspace={workspace}
                fill={fill}
                position={index + 1}
                failed={error?.item === index + 1}
                submitting={submitting}
                onRemove={onRemove}
              />
            ))}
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

/** One queued fill, numbered from 1 and painted red when it is the one that stopped the batch. */
function QueuedFillRow({
  workspace,
  fill,
  position,
  failed,
  submitting,
  onRemove,
}: {
  workspace: Workspace;
  fill: QueuedFill;
  position: number;
  failed: boolean;
  submitting: boolean;
  onRemove: (key: string) => void;
}) {
  const lot = lotById(workspace, fill.lotId);
  return (
    <li
      data-failed={failed || undefined}
      className={cn(
        "flex items-center gap-2.5 rounded-md border px-2.5 py-2",
        failed ? "border-danger/50 bg-danger-soft" : "border-border",
      )}
    >
      <span
        className={cn(
          "flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
          failed ? "bg-danger-solid text-white" : "bg-surface-2 text-fg-muted",
        )}
      >
        {position}
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-base font-medium text-fg">{lot?.name ?? "Unknown lot"}</div>
        <div className="flex items-center gap-1.5 text-sm text-fg-subtle tabular-nums">
          {formatQuantity(fill.quantity)} units ·
          <Hash value={fill.permitId} label="Prescription id" head={6} tail={4} />
        </div>
      </div>
      <IconButton
        label={`Remove item ${position}`}
        size="sm"
        icon={<Trash2 aria-hidden />}
        disabled={submitting}
        onClick={() => onRemove(fill.key)}
      />
    </li>
  );
}
