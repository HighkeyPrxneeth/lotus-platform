/** Tests for `lossEntries`: how ledger loss records become rows on the Losses screen. */
import { describe, expect, it } from "vitest";
import type { StockAdjustment } from "@/lib/api/types";
import { lossEntries, type LossEntry } from "./categories";

const adjustment = (id: string, reason: string): StockAdjustment => ({
  id,
  lotId: "lot-1",
  orgId: "org-1",
  quantity: "4",
  bucket: "available",
  reason,
  at: 1,
});

describe("lossEntries", () => {
  it("reads a colleague's entry from the ledger's reason", () => {
    const [entry] = lossEntries(
      [adjustment("a", `Breakage: Dropped crate Evidence photo.jpg sha256:${"ab".repeat(32)}`)],
      [],
    );
    expect(entry).toMatchObject({ kind: "Breakage", reason: "Dropped crate" });
  });

  it("prefers the fuller entry this user kept, with its evidence link", () => {
    const kept = { id: "a", evidence: { id: "d", name: "n", digest: "x" } } as LossEntry;
    expect(lossEntries([adjustment("a", "Lost: Missing")], [kept])[0]).toBe(kept);
  });

  it("shows a reason in any other shape as it stands", () => {
    expect(lossEntries([adjustment("a", "Stocktake")], [])[0]).toMatchObject({
      kind: null,
      reason: "Stocktake",
    });
  });
});
