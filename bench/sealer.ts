// Seals pending fills during a run, the way the API's sealer does, so fills and seals really
// compete. It counts its own failures, because a seal should never conflict with a fill.
import { randomBytes } from "node:crypto";
import type { GatewayConfig } from "../network/lib/identities.ts";
import { RELAY_ID, SMOKE_CHANNEL } from "../network/lib/settings.ts";
import { decode, Gateways } from "../network/test/support.ts";

const INTERVAL_MS = 2_000;
const SEAL_BATCH = 200;

export interface SealStats {
  seals: number;
  fillsSealed: number;
  failedSeals: number;
  /** Fills still waiting after the final pass. */
  leftPending: number;
  sealMsP50: number;
  sealMsMax: number;
}

export function startSealer(config: GatewayConfig) {
  const gateways = new Gateways();
  const reader = gateways.contract(
    config.identities[config.publicReader.id]!,
    SMOKE_CHANNEL,
    config.chaincode,
  );
  const relay = gateways.contract(config.identities[RELAY_ID]!, SMOKE_CHANNEL, config.chaincode);
  const durations: number[] = [];
  let fillsSealed = 0;
  let failedSeals = 0;
  let stopping = false;

  const pending = async () =>
    decode<{ lotId: string; commitment: string }[]>(
      await reader.evaluateTransaction("PendingFills"),
    );

  async function pass() {
    const byLot = new Map<string, string[]>();
    for (const { lotId, commitment } of await pending())
      byLot.set(lotId, [...(byLot.get(lotId) ?? []), commitment]);
    for (const [lotId, commitments] of byLot)
      for (let start = 0; start < commitments.length; start += SEAL_BATCH) {
        const batch = commitments.slice(start, start + SEAL_BATCH);
        const started = performance.now();
        try {
          const requestId = `seal-${randomBytes(12).toString("hex")}`;
          const payload = JSON.stringify({ lotId, commitments: batch });
          await relay.submitTransaction("Execute", requestId, "seal", payload);
          durations.push(performance.now() - started);
          fillsSealed += batch.length;
        } catch {
          failedSeals++;
        }
      }
  }

  const loop = (async () => {
    while (!stopping) {
      await pass();
      await new Promise((done) => setTimeout(done, INTERVAL_MS));
    }
  })();

  return {
    async stop(): Promise<SealStats> {
      stopping = true;
      await loop;
      await pass();
      const leftPending = (await pending()).length;
      gateways.close();
      const sorted = durations.sort((a, b) => a - b);
      return {
        seals: sorted.length,
        fillsSealed,
        failedSeals,
        leftPending,
        sealMsP50: Math.round(sorted[Math.floor(sorted.length / 2)] ?? 0),
        sealMsMax: Math.round(sorted.at(-1) ?? 0),
      };
    },
  };
}
