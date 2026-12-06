// Tests for the background sealer, with a stand-in ledger.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Ledger } from "../src/ledger/types.ts";
import { Sealer } from "../src/services/sealer.ts";

test("one lot whose seal fails does not stop the other lots being sealed", async () => {
  const sealedLots: string[] = [];
  const ledger = {
    pendingFills: async () => [
      { lotId: "lot-a", commitment: "1" },
      { lotId: "lot-b", commitment: "2" },
    ],
    run: async (_actor: unknown, _command: string, payload: { lotId: string }) => {
      if (payload.lotId === "lot-a") throw new Error("lot-a cannot be sealed");
      sealedLots.push(payload.lotId);
      return {};
    },
  } as unknown as Ledger;

  // The failure is still reported, after every lot has had its turn.
  await assert.rejects(new Sealer(ledger, 0).flush(), /lot-a cannot be sealed/);
  assert.deepEqual(sealedLots, ["lot-b"]);
});
