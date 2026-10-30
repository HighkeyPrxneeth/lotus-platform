import { FlaskConical, Play } from "lucide-react";
import { useState } from "react";
import {
  Badge,
  Button,
  Callout,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  PageHeader,
  Select,
  Skeleton,
  Textarea,
  toast,
} from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useReplayRecall, useWorkspace } from "@/lib/api/queries";
import type { FdaEvent, ReplayResult } from "@/lib/api/types";
import sourceSamples from "@/data/fda-replay.json";
import { ReplayComparison } from "./ReplayComparison";

const events: FdaEvent[] = sourceSamples.events;

export default function ReplaySection() {
  const workspace = useWorkspace();
  const replay = useReplayRecall();
  const [index, setIndex] = useState(0);
  const [instructions, setInstructions] = useState("");
  const [result, setResult] = useState<ReplayResult | null>(null);
  const event = events[index];

  if (workspace.isPending) return <Skeleton className="h-40" />;

  if (!workspace.data?.sandbox)
    return (
      <>
        <PageHeader title="Replay lab" />
        <EmptyState
          bordered
          icon={<FlaskConical aria-hidden />}
          title="Replay runs only in the isolated sandbox"
          description="This workspace is connected to live inventory, where a replayed notice would issue a real recall. Start the sandbox profile, register the staged lots and sign in as its safety authority."
        />
      </>
    );

  const run = () => {
    if (!event) return;
    replay.mutate(
      { event, ...(instructions.trim() ? { instructions: instructions.trim() } : {}) },
      {
        onSuccess: (outcome) => {
          setResult(outcome);
          toast.success(
            `${outcome.recalled.length} sandbox ${outcome.recalled.length === 1 ? "recall" : "recalls"} committed`,
          );
        },
      },
    );
  };

  return (
    <>
      <PageHeader
        eyebrow={<Badge tone="warning">Sandbox data only</Badge>}
        title="Replay lab"
        description="Replay a recorded notice against staged lots, and compare recalling a whole product with recalling the exact lots named."
      />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Notice to replay"
            description={
              sourceSamples.sample
                ? "Illustrative notices, not real FDA data."
                : "Recorded openFDA notices."
            }
          />
          <CardBody className="grid gap-4">
            <Field label="Source notice">
              <Select
                value={String(index)}
                onValueChange={(value) => {
                  setIndex(Number(value));
                  setResult(null);
                  replay.reset();
                }}
                options={events.map((e, i) => ({
                  value: String(i),
                  label: `${e.recall_number} · ${e.classification}`,
                }))}
              />
            </Field>
            {event && (
              <dl className="grid gap-2 rounded-md bg-surface-2 p-3">
                <div>
                  <dt className="text-sm text-fg-muted">Product</dt>
                  <dd className="text-fg">{event.product_description}</dd>
                </div>
                <div>
                  <dt className="text-sm text-fg-muted">Reason</dt>
                  <dd className="text-fg">{event.reason_for_recall}</dd>
                </div>
                <div>
                  <dt className="text-sm text-fg-muted">Lot scope in the notice</dt>
                  <dd className="text-fg">{event.code_info}</dd>
                </div>
              </dl>
            )}
            <Field
              label="Patient instructions"
              hint="Optional. A neutral default is used if empty."
            >
              <Textarea
                rows={2}
                maxLength={2000}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
              />
            </Field>
            {replay.isError && (
              <Callout tone="warning" title="Nothing was recalled">
                {errorMessage(replay.error)}
              </Callout>
            )}
            <div>
              <Button loading={replay.isPending} leadingIcon={<Play aria-hidden />} onClick={run}>
                Replay exact lots
              </Button>
            </div>
          </CardBody>
        </Card>
        <ReplayComparison result={result} />
      </div>
    </>
  );
}
