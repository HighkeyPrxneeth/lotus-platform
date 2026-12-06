// Tests for the background sealer, with a stand-in ledger.
import assert from "node:assert/strict";
import { test } from "node:test";
import { HttpError } from "../src/http/errors.ts";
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

test("a seal that fails on the timer is logged, not silently dropped", async (t) => {
  const logged = t.mock.method(console, "error", () => {});
  const ledger = {
    pendingFills: async () => [{ lotId: "lot-a", commitment: "1" }],
    run: async () => {
      throw new Error("lot-a cannot be sealed");
    },
  } as unknown as Ledger;
  const sealer = new Sealer(ledger, 5);
  sealer.start();
  await new Promise((resolve) => setTimeout(resolve, 60));
  await sealer.stop();
  assert.ok(logged.mock.callCount() >= 1);
  assert.match(String(logged.mock.calls[0]!.arguments.join(" ")), /lot-a cannot be sealed/);
});

test("a ledger that cannot be reached ends the pass instead of timing out lot after lot", async () => {
  const attemptedLots: string[] = [];
  const ledger = {
    pendingFills: async () => [
      { lotId: "lot-a", commitment: "1" },
      { lotId: "lot-b", commitment: "2" },
    ],
    run: async (_actor: unknown, _command: string, payload: { lotId: string }) => {
      attemptedLots.push(payload.lotId);
      throw new HttpError(503, "FIREFLY_UNAVAILABLE", "FireFly is unavailable.");
    },
  } as unknown as Ledger;

  await assert.rejects(new Sealer(ledger, 0).flush(), { code: "FIREFLY_UNAVAILABLE" });
  assert.deepEqual(attemptedLots, ["lot-a"], "lot-b waits for the next pass");
});
