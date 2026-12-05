/**
 * The prescriber's Overview panel: active permits that need attention because they expire soon or
 * a lot of their product was recalled.
 */
import { FilePlus2 } from "lucide-react";
import { Link } from "react-router";
import { Button, Card, CardHeader } from "@/design";
import type { Workspace } from "@/lib/api/types";
import { formatDate, nowSeconds } from "@/lib/format";
import { permitState, productKey } from "@/lib/console/permits";
import { TaskRow } from "./TaskRow";

/** Active permits ending within this many days are flagged. */
const EXPIRING_DAYS = 14;

export function PrescriberPanel({ workspace }: { workspace: Workspace }) {
  const activePermits = workspace.permits.filter((permit) => permitState(permit) === "active");
  const expiringBefore = nowSeconds() + EXPIRING_DAYS * 86_400;
  const expiringPermits = activePermits
    .filter((permit) => permit.expiry <= expiringBefore)
    .sort((a, b) => a.expiry - b.expiry);
  // A permit names a product (namespace and code), not a lot, so match on the product.
  const recalledProducts = new Set(
    workspace.lots.filter((lot) => lot.recallId).map((lot) => productKey(lot)),
  );
  const affectedPermits = activePermits.filter((permit) =>
    recalledProducts.has(productKey(permit)),
  );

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
      {expiringPermits.length + affectedPermits.length > 0 ? (
        <ul className="divide-y divide-border border-t border-border">
          {affectedPermits.length > 0 && (
            <TaskRow
              to="/console/permits"
              count={affectedPermits.length}
              title="Active permits for a product with a recalled lot"
              detail="Pharmacies can’t dispense the recalled lot. Other lots stay available."
            />
          )}
          {expiringPermits.length > 0 && (
            <TaskRow
              to="/console/permits"
              count={expiringPermits.length}
              title={`Expiring within ${EXPIRING_DAYS} days`}
              detail={`The next one ends on ${formatDate(expiringPermits[0]!.expiry)}.`}
            />
          )}
        </ul>
      ) : (
        <p className="border-t border-border px-5 py-3 text-fg-muted">
          Nothing needs attention. {activePermits.length} active{" "}
          {activePermits.length === 1 ? "permit" : "permits"}.
        </p>
      )}
    </Card>
  );
}
