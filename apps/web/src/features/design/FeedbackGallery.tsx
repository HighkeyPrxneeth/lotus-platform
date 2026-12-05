// The "Feedback & media" section of the design gallery: callouts, empty states, loading
// indicators, and the QR code and scanner.
import { Inbox } from "lucide-react";
import { useState } from "react";
import {
  Button,
  Callout,
  EmptyState,
  LiveDot,
  QRCode,
  QrScanner,
  Skeleton,
  Spinner,
} from "@/design";
import { ExampleRow, GroupTitle, Specimen } from "./Specimen";

export function FeedbackGallery() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
      <GroupTitle id="feedback">Feedback & media</GroupTitle>
      <CalloutSpecimen />
      <EmptyStateSpecimen />
      <LoadingSpecimen />
      <QrCodeSpecimen />
    </div>
  );
}

function CalloutSpecimen() {
  return (
    <Specimen
      name="Callout"
      file="Callout.tsx"
      note="Inline messages. API errors appear here in plain language."
    >
      <div className="grid gap-3">
        <Callout tone="info" title="Matching happens on this device">
          Your browser compares commitments locally; nothing is sent.
        </Callout>
        <Callout tone="success" title="Committed">
          The shipment was recorded in block 1,285.
        </Callout>
        <Callout tone="warning" title="Expiring soon">
          Lot B11902 expires in 12 days.
        </Callout>
        <Callout
          tone="danger"
          action={
            <Button size="sm" variant="secondary">
              Retry
            </Button>
          }
        >
          The ledger didn’t confirm this in time. It’s safe to retry: the same request is never
          recorded twice.
        </Callout>
      </div>
    </Specimen>
  );
}

function EmptyStateSpecimen() {
  return (
    <Specimen
      name="EmptyState"
      file="EmptyState.tsx"
      note="Every empty list says what will appear and how to start."
    >
      <EmptyState
        bordered
        icon={<Inbox aria-hidden />}
        title="No incoming shipments"
        description="When a distributor sends you stock it appears here for you to accept or reject."
        action={<Button variant="secondary">Refresh</Button>}
      />
    </Specimen>
  );
}

function LoadingSpecimen() {
  return (
    <Specimen
      name="Skeleton · Spinner · LiveDot"
      file="Skeleton.tsx, Spinner.tsx, LiveDot.tsx"
      note="Skeletons for content; spinners only inside buttons."
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="grid gap-2">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
        </div>
        <ExampleRow>
          <Spinner label="Loading" />
          <span className="inline-flex items-center gap-2 text-base text-fg-muted">
            <LiveDot state="live" /> Live
          </span>
          <span className="inline-flex items-center gap-2 text-base text-fg-muted">
            <LiveDot state="connecting" /> Connecting
          </span>
          <span className="inline-flex items-center gap-2 text-base text-fg-muted">
            <LiveDot state="offline" /> Offline
          </span>
        </ExampleRow>
      </div>
    </Specimen>
  );
}

/** The scanner's last result is shown under it, so the example can be tried for real. */
function QrCodeSpecimen() {
  const [scanned, setScanned] = useState<string>();
  return (
    <Specimen
      name="QRCode · QrScanner"
      file="QRCode.tsx, QrScanner.tsx"
      note="Codes are always dark on white so every scanner can read them."
    >
      <div className="grid items-start gap-8 md:grid-cols-[auto_1fr]">
        <QRCode
          value="https://lotus.example/verify?code=0093-3109&lot=A24117"
          size={160}
          label="Example pack code"
          caption="Example pack code"
        />
        <div className="grid gap-3">
          <QrScanner onResult={setScanned} />
          {scanned && (
            <p className="text-sm text-fg-muted">
              Read: <span className="font-mono break-all text-fg">{scanned}</span>
            </p>
          )}
        </div>
      </div>
    </Specimen>
  );
}
