// Seals pending fills during a run, the way the API's sealer does, so fills and seals really
// compete. It counts its own failures, because a seal should never conflict with a fill.
// A dispense records its fill as pending; a seal, submitted by the anonymous relay identity, adds
// a lot's pending fills to the lot's Merkle tree so patients can prove membership.
import { randomBytes } from "node:crypto";
import type { GatewayConfig } from "../network/lib/identities.ts";
import { RELAY_ID, SMOKE_CHANNEL } from "../network/lib/settings.ts";
import { decode, Gateways } from "../network/test/support.ts";

const INTERVAL_MS = 2_000;
const SEAL_BATCH = 200;

interface SealStats {
  seals: number;
  fillsSealed: number;
  failedSeals: number;
  /** Fills still waiting after the final pass. */
  leftPending: number;
  sealMsP50: number;
  sealMsMax: number;
}

/** Seals every two seconds until `stop`, which runs one last pass and returns the statistics. */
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

  const readPendingFills = async () =>
    decode<{ lotId: string; commitment: string }[]>(
      await reader.evaluateTransaction("PendingFills"),
    );

  /** Seals every pending fill, lot by lot, at most `SEAL_BATCH` fills per transaction. */
  async function sealPendingFills() {
    const byLot = new Map<string, string[]>();
    for (const { lotId, commitment } of await readPendingFills())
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
      await sealPendingFills();
      await new Promise((done) => setTimeout(done, INTERVAL_MS));
    }
  })();

  return {
    async stop(): Promise<SealStats> {
      stopping = true;
      await loop;
      await sealPendingFills();
      const leftPending = (await readPendingFills()).length;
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
