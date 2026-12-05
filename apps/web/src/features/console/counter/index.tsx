/**
 * The pharmacy's dispensing counter. "Single fill" dispenses one prescription at a time; "Batch"
 * queues several fills and commits them all at once, all or nothing. Recent fills sit alongside.
 */
import { useState } from "react";
import { PageHeader, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger, toast } from "@/design";
import { useConsoleSection } from "@/app/console/useConsoleSection";
import { errorMessage } from "@/lib/api/client";
import { useCommand, useWorkspace } from "@/lib/api/queries";
import type { SignedReceipt } from "@/lib/api/types";
import { batchFailure } from "@/lib/console/counter-code";
import { useDraftList } from "@/lib/console/draft-list";
import { BatchQueue, type BatchError } from "./BatchQueue";
import { BatchReceipts } from "./BatchReceipts";
import { FillFlow } from "./FillFlow";
import { RecentFills } from "./RecentFills";
import type { QueuedFill } from "./review";

export default function CounterSection() {
  const section = useConsoleSection();
  const { data: workspace } = useWorkspace();
  // The batch queue lives in the user's sealed draft store (encrypted at rest on the server),
  // because each queued fill carries a permit secret. One queue per staff member.
  const batchQueue = useDraftList<QueuedFill>(workspace ? `fills_${workspace.user.id}` : undefined);
  const batchCommit = useCommand<{ receipts: SignedReceipt[] }>();
  const [mode, setMode] = useState<"single" | "batch">("single");
  const [batchError, setBatchError] = useState<BatchError | null>(null);
  const [receipts, setReceipts] = useState<SignedReceipt[] | null>(null);
  const queue = batchQueue.items;

  const updateQueue = async (next: QueuedFill[]) => {
    setBatchError(null);
    try {
      await batchQueue.write(next);
    } catch (error) {
      toast.error("The batch queue couldn’t be saved", { description: errorMessage(error) });
    }
  };

  const submitBatch = () => {
    setBatchError(null);
    batchCommit.mutate(
      {
        name: "dispenseBatch",
        payload: {
          // The queue key is only for this screen; the ledger never sees it.
          items: queue.map((fill) => ({
            lotId: fill.lotId,
            permitId: fill.permitId,
            permitSecret: fill.permitSecret,
            commitment: fill.commitment,
            quantity: fill.quantity,
          })),
        },
      },
      {
        onSuccess: async (response) => {
          setReceipts(response.result.receipts);
          toast.success("Batch committed", { description: "Every fill was recorded." });
          await updateQueue([]);
        },
        onError: (error) => {
          // The ledger names the failing fill as "Item N: reason", so its row can be highlighted.
          const failure = batchFailure(errorMessage(error));
          setBatchError(
            failure
              ? { item: failure.item, message: failure.reason }
              : { item: null, message: errorMessage(error) },
          );
        },
      },
    );
  };

  return (
    <>
      <PageHeader title={section?.title} description={section?.description} />
      {!workspace ? (
        <Skeleton className="h-96 w-full" />
      ) : (
        <Tabs value={mode} onValueChange={(value) => setMode(value as typeof mode)}>
          <TabsList>
            <TabsTrigger value="single">Single fill</TabsTrigger>
            <TabsTrigger value="batch" count={queue.length || undefined}>
              Batch
            </TabsTrigger>
          </TabsList>
          {/* One panel whose value follows the selected tab, so both tabs share it. Switching
              tabs keeps the same FillFlow mounted, and a fill in progress isn't lost. */}
          <TabsContent value={mode}>
            <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
              {receipts ? (
                <BatchReceipts
                  workspace={workspace}
                  receipts={receipts}
                  onDone={() => setReceipts(null)}
                />
              ) : (
                <FillFlow
                  workspace={workspace}
                  mode={mode}
                  queue={queue}
                  onQueue={async (fill) => {
                    setBatchError(null);
                    await batchQueue.enqueue(fill);
                  }}
                />
              )}
              <div className="grid gap-4">
                {mode === "batch" && (
                  <BatchQueue
                    workspace={workspace}
                    queue={queue}
                    error={batchError}
                    submitting={batchCommit.isPending}
                    onRemove={(key) => updateQueue(queue.filter((fill) => fill.key !== key))}
                    onClear={() => updateQueue([])}
                    onSubmit={submitBatch}
                  />
                )}
                <RecentFills workspace={workspace} />
              </div>
            </div>
          </TabsContent>
        </Tabs>
      )}
    </>
  );
}
