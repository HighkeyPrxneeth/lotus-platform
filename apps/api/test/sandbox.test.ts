// Tests for the sandbox recall replay: replaying an openFDA notice against staged lots.
import assert from "node:assert/strict";
import { test } from "node:test";
import { stockedLot, staffWorkspace, startService } from "./support/harness.ts";

test("a replayed notice with no stated reason records a readable reason, not 'undefined'", async (t) => {
  const { base } = await startService(t, { sandbox: true });
  const workspace = await staffWorkspace(base);
  await stockedLot(workspace, { lotNumber: "AB1234" });
  // stockedLot registers NDC 0002-1433-80; the notice names that product and lot, nothing else.
  const replay = await workspace.staff.Authority.call("/sandbox/replay", {
    event: { classification: "Class II", product_ndc: ["0002-1433-80"], code_info: "Lot AB1234" },
  });
  assert.equal(replay.status, 200);
  assert.equal(replay.recalled.length, 1);
  assert.equal(replay.recalled[0].reason, "The source notice gives no reason.");
});
