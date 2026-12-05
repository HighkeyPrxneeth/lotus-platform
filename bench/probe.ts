// Estimates what the ledger-wide scans can serve right now. Requests run one after another, and
// the single-threaded chaincode process serves them one at a time, so capacity is the inverse of
// the median latency.
import type { GatewayConfig, GatewayIdentity } from "../network/lib/identities.ts";
import { SMOKE_CHANNEL } from "../network/lib/settings.ts";
import { decode, Gateways } from "../network/test/support.ts";
import type { ReadCapacity } from "./plan.ts";

/** Requests timed per scan; an odd number has a true median. */
const SAMPLES = 9;

export async function probeReads(
  config: GatewayConfig,
  pharmacy: GatewayIdentity,
): Promise<ReadCapacity & { lots: number; leaves: number }> {
  const gateways = new Gateways();
  const channelContract = (identity: GatewayIdentity) =>
    gateways.contract(identity, SMOKE_CHANNEL, config.chaincode);
  const reader = channelContract(config.identities[config.publicReader.id]!);
  const staff = channelContract(pharmacy);

  /** Times `SAMPLES` reads one after another and turns the median into requests per second. */
  const medianTps = async (read: () => Promise<Uint8Array>) => {
    const times: number[] = [];
    for (let n = 0; n < SAMPLES; n++) {
      const begun = performance.now();
      await read();
      times.push(performance.now() - begun);
    }
    const median = times.sort((a, b) => a - b)[Math.floor(SAMPLES / 2)]!;
    return 1000 / median;
  };

  try {
    const feedTps = await medianTps(() => reader.evaluateTransaction("PublicFeed"));
    const snapshotTps = await medianTps(() => staff.evaluateTransaction("Snapshot"));
    const feed = decode(await reader.evaluateTransaction("PublicFeed"));
    return { feedTps, snapshotTps, lots: feed.lots.length, leaves: feed.leaves.length };
  } finally {
    gateways.close();
  }
}
