/**
 * A recall's "Safety reports" card: how many anonymous side-effect reports the lot has, their mean
 * severity, and a link to the lot's investigation.
 */
import { Activity } from "lucide-react";
import { Link } from "react-router";
import { Button, Card, CardBody, CardHeader, StatusPill } from "@/design";
import type { Lot } from "@/lib/api/types";
import { formatQuantity } from "@/lib/format";
import { averageSeverity } from "@/lib/console/recall-records";

export function SafetyReportsCard({ lot }: { lot: Lot }) {
  const meanSeverity = averageSeverity(lot);
  return (
    <Card>
      <CardHeader
        title="Safety reports"
        actions={
          lot.safetySignal ? (
            <StatusPill tone="warning" icon={<Activity aria-hidden />}>
              Signal
            </StatusPill>
          ) : undefined
        }
      />
      <CardBody>
        <div className="flex items-baseline gap-6">
          <div>
            <div className="text-2xl font-semibold tracking-tight text-fg tabular-nums">
              {formatQuantity(lot.reportCount)}
            </div>
            <div className="text-sm text-fg-muted">Anonymous reports</div>
          </div>
          {meanSeverity !== null && (
            <div>
              <div className="text-2xl font-semibold tracking-tight text-fg tabular-nums">
                {meanSeverity.toFixed(1)}
              </div>
              <div className="text-sm text-fg-muted">Mean severity, of 5</div>
            </div>
          )}
        </div>
        <Button asChild variant="secondary" size="sm" className="mt-4">
          <Link to={`/console/investigations?lot=${encodeURIComponent(lot.id)}`}>
            Open investigation
          </Link>
        </Button>
      </CardBody>
    </Card>
  );
}
