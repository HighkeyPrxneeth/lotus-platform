import { FilePlus2 } from "lucide-react";
import { Link } from "react-router";
import { Button, Card, CardHeader } from "@/design";
import type { Workspace } from "@/lib/api/types";
import { formatDate, nowSeconds } from "@/lib/format";
import { permitState, productKey } from "@/lib/console/permits";
import { TaskRow } from "./TaskRow";

const EXPIRING_DAYS = 14;

export function PrescriberPanel({ workspace }: { workspace: Workspace }) {
  const active = workspace.permits.filter((permit) => permitState(permit) === "active");
  const soon = nowSeconds() + EXPIRING_DAYS * 86_400;
  const expiring = active
    .filter((permit) => permit.expiry <= soon)
    .sort((a, b) => a.expiry - b.expiry);
  const recalled = new Set(
    workspace.lots.filter((lot) => lot.recallId).map((lot) => productKey(lot)),
  );
  const affected = active.filter((permit) => recalled.has(productKey(permit)));

  return (
    <Card className="mt-4">
      <CardHeader
        title="Your next action"
        description="Permits need attention when they near expiry or a lot of their product is recalled."
        actions={
          <Button asChild size="sm" leadingIcon={<FilePlus2 aria-hidden />}>
            <Link to="/console/prescribe">Issue a permit</Link>
          </Button>
        }
      />
      {expiring.length + affected.length > 0 ? (
        <ul className="divide-y divide-border border-t border-border">
          {affected.length > 0 && (
            <TaskRow
              to="/console/permits"
              count={affected.length}
              title="Active permits for a product with a recalled lot"
              detail="Pharmacies can’t dispense the recalled lot. Other lots stay available."
            />
          )}
          {expiring.length > 0 && (
            <TaskRow
              to="/console/permits"
              count={expiring.length}
              title={`Expiring within ${EXPIRING_DAYS} days`}
              detail={`The next one ends on ${formatDate(expiring[0]!.expiry)}.`}
            />
          )}
        </ul>
      ) : (
        <p className="border-t border-border px-5 py-3 text-fg-muted">
          Nothing needs attention. {active.length} active{" "}
          {active.length === 1 ? "permit" : "permits"}.
        </p>
      )}
    </Card>
  );
}
