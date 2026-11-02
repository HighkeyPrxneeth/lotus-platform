import { randomUUID } from "node:crypto";
import type { Ledger } from "../ledger/types.ts";
import { RELAY_ACTOR } from "../ledger/local.ts";

/** Matches the seal command's limit. */
const SEAL_BATCH = 200;

/**
 * Folds pending fills into their lots' trees. It polls a small dedicated query rather than the
 * public feed, so it stays cheap as the ledger grows and also seals fills it didn't see go past,
 * such as those made before a restart. A failed seal is retried on the next pass; sealing a fill
 * twice is harmless, so a stale list does no damage.
 */
export class Sealer {
  private readonly ledger: Ledger;
  private readonly intervalMs: number;
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<void> = Promise.resolve();

  constructor(ledger: Ledger, intervalMs: number) {
    this.ledger = ledger;
    this.intervalMs = intervalMs;
  }

  start() {
    if (this.intervalMs <= 0) return;
    this.timer = setInterval(() => void this.flush().catch(() => {}), this.intervalMs);
    this.timer.unref();
  }

  /** Seals everything pending now. Passes run one at a time. */
  flush(): Promise<void> {
    const pass = this.running.catch(() => {}).then(() => this.sealPending());
    this.running = pass;
    return pass;
  }

  private async sealPending() {
    const byLot = new Map<string, string[]>();
    for (const { lotId, commitment } of await this.ledger.pendingFills())
      byLot.set(lotId, [...(byLot.get(lotId) ?? []), commitment]);
    for (const [lotId, commitments] of byLot)
      for (let start = 0; start < commitments.length; start += SEAL_BATCH)
        await this.ledger.run(
          RELAY_ACTOR,
          "seal",
          { lotId, commitments: commitments.slice(start, start + SEAL_BATCH) },
          randomUUID(),
        );
  }

  async stop() {
    if (this.timer) clearInterval(this.timer);
    await this.running.catch(() => {});
  }
}
