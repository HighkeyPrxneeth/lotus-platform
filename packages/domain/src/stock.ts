/** Stock records: an empty one for a new (lot, organization) pair, and the one way to change a bucket. */
import { fail } from "./errors.ts";
import type { Stock, StockBucket } from "./model.ts";

export const blankStock = (lotId: string, orgId: string | null): Stock => ({
  lotId,
  orgId,
  fills: 0,
  available: "0",
  quarantine: "0",
  inTransit: "0",
  inbound: "0",
  dispensed: "0",
  returned: "0",
  shrinkage: "0",
});

/** Moves one bucket by `change`; no bucket may ever go negative. */
export function adjust(stock: Stock, bucket: StockBucket, change: bigint): void {
  const value = BigInt(stock[bucket]) + change;
  fail(value >= 0n, "INSUFFICIENT_STOCK", "This quantity exceeds eligible stock.");
  stock[bucket] = value.toString();
}
