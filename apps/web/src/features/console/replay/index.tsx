/**
 * "Replay lab" for the safety authority, available only in the isolated sandbox: replay a recorded
 * recall notice against staged lots, recalling only the exact lots it names, and compare that
 * with what recalling the whole product would have touched.
 */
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

/** The recorded notices bundled with the app (openFDA records, or illustrative samples). */
const recordedNotices: FdaEvent[] = sourceSamples.events;

export default function ReplaySection() {
  const workspace = useWorkspace();
  const replay = useReplayRecall();
  const [noticeIndex, setNoticeIndex] = useState(0);
  const [instructions, setInstructions] = useState("");
  const [result, setResult] = useState<ReplayResult | null>(null);
  const notice = recordedNotices[noticeIndex];

  if (workspace.isPending) return <Skeleton className="h-40" />;

  // On a live network a replayed notice would issue a real recall, so the lab is sandbox only.
  if (!workspace.data?.sandbox) return <SandboxOnly />;

  const run = () => {
    if (!notice) return;
    replay.mutate(
      { event: notice, ...(instructions.trim() ? { instructions: instructions.trim() } : {}) },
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
                value={String(noticeIndex)}
                onValueChange={(value) => {
                  // A different notice clears the last result and any error.
                  setNoticeIndex(Number(value));
                  setResult(null);
                  replay.reset();
                }}
                options={recordedNotices.map((option, i) => ({
                  value: String(i),
                  label: `${option.recall_number} · ${option.classification}`,
                }))}
              />
            </Field>
            {notice && <NoticeDetails notice={notice} />}
            <Field
              label="Patient instructions"
              hint="Optional. A neutral default is used if empty."
            >
              <Textarea
                rows={2}
                maxLength={2000}
                value={instructions}
                onChange={(event) => setInstructions(event.target.value)}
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

function SandboxOnly() {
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
}

/** The chosen notice's product, reason and lot scope, as written in the source record. */
function NoticeDetails({ notice }: { notice: FdaEvent }) {
  return (
    <dl className="grid gap-2 rounded-md bg-surface-2 p-3">
      <div>
        <dt className="text-sm text-fg-muted">Product</dt>
        <dd className="text-fg">{notice.product_description}</dd>
      </div>
      <div>
        <dt className="text-sm text-fg-muted">Reason</dt>
        <dd className="text-fg">{notice.reason_for_recall}</dd>
      </div>
      <div>
        <dt className="text-sm text-fg-muted">Lot scope in the notice</dt>
        <dd className="text-fg">{notice.code_info}</dd>
      </div>
    </dl>
  );
}
