// The public facts shown for one matching lot on the verify page: any recall instructions, the
// lot's identity and dates, its custody trail by role, and the certificate download.
import { Download, Info, ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Badge, Card, CardBody, CardHeader, CustodyTrail, Hash, StatusPill } from "@/design";
import { documentUrl } from "@/lib/api/endpoints";
import type { PublicCustody, PublicLot, PublicRecall } from "@/lib/api/types";
import { custodySteps } from "@/lib/console/custody";
import { formatDate, formatDateTimeMs } from "@/lib/format";
import { recallClassDescriptions, recallClassNames } from "@/lib/roles";
import { lotOutcome } from "./outcome";

/** One labeled value in the lot's details grid. */
function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-fg-subtle">{label}</dt>
      <dd className="mt-0.5 truncate text-base text-fg">{children}</dd>
    </div>
  );
}

const outcomePills = {
  registered: <StatusPill tone="success">In date</StatusPill>,
  expired: <StatusPill tone="warning">Expired</StatusPill>,
  recalled: <StatusPill tone="danger">Recalled</StatusPill>,
};

interface LotSummaryProps {
  lot: PublicLot;
  custody: PublicCustody[];
  recall: PublicRecall | undefined;
  checkedAt: number;
}

/** Public facts about one lot: identity, expiry, custody by role and any recall instructions. */
export function LotSummary({ lot, custody, recall, checkedAt }: LotSummaryProps) {
  // The custody list covers every lot in the answer, so keep only this lot's movements.
  const movements = custody.filter((movement) => movement.lotId === lot.id);
  return (
    <div className="grid gap-4">
      {recall && <RecallInstructions recall={recall} />}
      <LotDetails lot={lot} checkedAt={checkedAt} />
      <CustodyCard movements={movements} />
      {lot.documentId && (
        <a
          href={documentUrl(lot.documentId)}
          className="inline-flex items-center gap-2 self-start rounded-md text-base font-medium text-accent-text hover:underline"
        >
          <Download className="size-4" aria-hidden />
          Download the certificate of analysis
        </a>
      )}
    </div>
  );
}

function RecallInstructions({ recall }: { recall: PublicRecall }) {
  return (
    <Card tone="danger" className="overflow-hidden">
      <div className="flex items-start gap-3 border-b border-danger/20 bg-danger-soft px-5 py-4">
        <ShieldAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold text-fg">Official instructions</h3>
            <Badge tone="danger" variant="outline">
              {recallClassNames[recall.classification]}
            </Badge>
          </div>
          <p className="mt-0.5 text-sm text-fg-muted">
            {recallClassDescriptions[recall.classification]}
          </p>
        </div>
      </div>
      <CardBody className="grid gap-3 pt-4">
        <p className="text-lg text-fg">{recall.instructions}</p>
        <p className="text-base text-fg-muted">
          <span className="font-medium text-fg">Reason: </span>
          {recall.reason}
        </p>
        <p className="text-sm text-fg-subtle">Issued {formatDate(recall.issuedAt)}</p>
      </CardBody>
    </Card>
  );
}

function LotDetails({ lot, checkedAt }: { lot: PublicLot; checkedAt: number }) {
  return (
    <Card>
      <CardHeader
        title={lot.name}
        description={lot.manufacturer}
        actions={outcomePills[lotOutcome(lot)]}
      />
      <CardBody>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
          <Detail label="Product code">
            <span className="font-mono text-[13px]">
              {lot.namespace} {lot.code}
            </span>
          </Detail>
          <Detail label="Lot number">
            <span className="font-mono text-[13px]">{lot.lotNumber}</span>
          </Detail>
          <Detail label="Expiry">{formatDate(lot.expiry)}</Detail>
          <Detail label="Registered">{formatDate(lot.registeredAt)}</Detail>
          <Detail label="Lot id">
            <Hash value={lot.id} label="Lot id" />
          </Detail>
          <Detail label="Checked">{formatDateTimeMs(checkedAt)}</Detail>
        </dl>
      </CardBody>
    </Card>
  );
}

/**
 * Who has held the lot, by kind of organization only. The dispensing step is passed as "withheld",
 * so no count of medicines handed to patients is ever shown.
 */
function CustodyCard({ movements }: { movements: PublicCustody[] }) {
  return (
    <Card>
      <CardHeader
        title="Custody"
        description="Which kinds of organization have held this lot, and whether each handover was accepted."
      />
      <CardBody className="pt-2">
        <CustodyTrail steps={custodySteps(movements, { dispensed: "withheld" })} />
        <p className="mt-5 flex gap-2 text-sm text-fg-subtle">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Roles and handover status are public. Organization names, quantities and anything about
          patients stay private.
        </p>
      </CardBody>
    </Card>
  );
}
