/**
 * The safety authority's (regulator's) Overview panel: safety signals with no recall yet, and
 * imported official notices that are ready for review or could not be matched to a lot.
 */
import { ShieldPlus } from "lucide-react";
import { Link } from "react-router";
import { Button, Card, CardHeader } from "@/design";
import { useImports } from "@/lib/api/queries";
import type { Workspace } from "@/lib/api/types";
import { latestNotices } from "@/lib/console/notices";
import { TaskRow } from "./TaskRow";

export function RegulatorPanel({ workspace }: { workspace: Workspace }) {
  const imports = useImports();
  const notices = latestNotices(imports.data ?? []);
  const openSignals = workspace.lots.filter((lot) => lot.safetySignal && !lot.recallId).length;
  // Notices that match exact lots, at least one of which isn't recalled yet.
  const readyNotices = notices.filter(
    (item) =>
      item.status === "exact-candidates" &&
      item.lotIds.some((id) => !workspace.lots.find((lot) => lot.id === id)?.recallId),
  ).length;
  const unresolvedNotices = notices.filter((item) => item.status === "unresolved").length;
  const nothingWaiting = openSignals + readyNotices + unresolvedNotices === 0;

  return (
    <Card className="mt-4">
      <CardHeader
        title="Awaiting your review"
        description="Safety signals and official notices that have no decision yet."
        actions={
          <Button asChild size="sm" leadingIcon={<ShieldPlus aria-hidden />}>
            <Link to="/console/recalls">Open recalls</Link>
          </Button>
        }
      />
      {nothingWaiting ? (
        <p className="border-t border-border px-5 py-3 text-fg-muted">
          Nothing is waiting. Import official notices from Recall sources to check them against
          registered lots.
        </p>
      ) : (
        <ul className="divide-y divide-border border-t border-border">
          {openSignals > 0 && (
            <TaskRow
              to="/console/investigations"
              count={openSignals}
              title="Safety signals under review"
              detail="Report thresholds crossed, with no recall yet."
            />
          )}
          {readyNotices > 0 && (
            <TaskRow
              to="/console/imports"
              count={readyNotices}
              title="Notices matching exact lots"
              detail="Each can become a draft recall after your review."
            />
          )}
          {unresolvedNotices > 0 && (
            <TaskRow
              to="/console/imports"
              count={unresolvedNotices}
              title="Unresolved notices"
              detail="No exact product and lot match. Nothing was mapped."
            />
          )}
        </ul>
      )}
    </Card>
  );
}
