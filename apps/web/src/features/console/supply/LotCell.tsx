/**
 * Table cells for a lot, shared by the supply screens: its name and codes, its status, its expiry.
 */
import { StatusPill } from "@/design";
import type { Lot } from "@/lib/api/types";
import { formatDate } from "@/lib/format";
import { daysUntil, expiresSoon, lotState } from "@/lib/console/supply";

/** Medicine name over its product code and lot, the primary cell of every supply table. */
export function LotCell({ lot }: { lot: Lot | undefined }) {
  if (!lot) return <span className="text-fg-subtle">Unknown lot</span>;
  return (
    <div className="min-w-0">
      <div className="truncate font-medium text-fg">{lot.name}</div>
      <div className="truncate text-sm text-fg-subtle">
        {lot.namespace} {lot.code} · lot <span className="font-mono text-xs">{lot.lotNumber}</span>
      </div>
    </div>
  );
}

/** Recalled, expired, expiring soon (within 90 days) or active, most serious first. */
export function LotStatus({ lot }: { lot: Lot }) {
  const state = lotState(lot);
  if (state === "recalled") return <StatusPill tone="danger">Recalled</StatusPill>;
  if (state === "expired") return <StatusPill tone="warning">Expired</StatusPill>;
  if (expiresSoon(lot)) return <StatusPill tone="warning">Expires soon</StatusPill>;
  return <StatusPill tone="success">Active</StatusPill>;
}

/** The expiry date with the days left underneath. */
export function ExpiryCell({ lot }: { lot: Lot }) {
  const daysLeft = daysUntil(lot.expiry);
  return (
    <div className="whitespace-nowrap">
      <div>{formatDate(lot.expiry)}</div>
      <div className="text-sm text-fg-subtle">
        {daysLeft > 0 ? `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left` : "Past expiry"}
      </div>
    </div>
  );
}
