// The sealer: a background job that regularly adds waiting fills to their lots' Merkle trees
// (trees of hashes whose root lets a patient prove a fill belongs to a lot without revealing
// which fill). A fill can be proven only after it is sealed.
import { randomUUID } from "node:crypto";
import type { Ledger } from "../ledger/types.ts";
import { RELAY_ACTOR } from "../ledger/local.ts";

/** Most commitments one seal command takes (the command's own limit). */
const SEAL_BATCH = 200;

/**
 * Error codes that mean the ledger itself can't be reached, not that one lot failed. Every other
 * lot would wait out the same timeout, so the pass ends and the next one tries again.
 */
const LEDGER_UNREACHABLE = new Set(["FIREFLY_UNAVAILABLE", "COMMIT_UNKNOWN"]);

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

  /** Starts sealing on a timer; an interval of 0 or less turns the timer off. */
  start() {
    if (this.intervalMs <= 0) return;
    // A failed pass is retried on the next tick, but logged so a lot that keeps failing is seen.
    const pass = () =>
      this.flush().catch((error) => console.error("LOTUS: sealing failed; retrying:", error));
    this.timer = setInterval(() => void pass(), this.intervalMs);
    // unref: the timer alone does not keep the process running.
    this.timer.unref();
  }

  /**
   * Seals everything pending now. Passes run one at a time: each waits for the one before,
   * and starts even if that one failed.
   */
  flush(): Promise<void> {
    const pass = this.running.catch(() => {}).then(() => this.sealPending());
    this.running = pass;
    return pass;
  }

  /**
   * Groups the pending fills by lot and seals each lot's fills in batches, one command at a time.
   * A lot whose seal fails is left for the next pass while the other lots carry on; the first
   * failure is then reported, once every lot has had its turn. If the ledger can't be reached at
   * all, the pass ends straight away.
   */
  private async sealPending() {
    const commitmentsByLot = new Map<string, string[]>();
    for (const { lotId, commitment } of await this.ledger.pendingFills()) {
      const commitments = commitmentsByLot.get(lotId) ?? [];
      commitments.push(commitment);
      commitmentsByLot.set(lotId, commitments);
    }
    const failures: unknown[] = [];
    for (const [lotId, commitments] of commitmentsByLot) {
      try {
        await this.sealLot(lotId, commitments);
      } catch (error) {
        if (LEDGER_UNREACHABLE.has((error as { code?: string })?.code ?? "")) throw error;
        failures.push(error);
      }
    }
    if (failures.length > 0) throw failures[0];
  }

  /** Seals one lot's pending fills, at most SEAL_BATCH per command. */
  private async sealLot(lotId: string, commitments: string[]) {
    for (let start = 0; start < commitments.length; start += SEAL_BATCH) {
      const batch = commitments.slice(start, start + SEAL_BATCH);
      await this.ledger.run(RELAY_ACTOR, "seal", { lotId, commitments: batch }, randomUUID());
    }
  }

  /** Stops the timer and waits for a pass that is still running. */
  async stop() {
    if (this.timer) clearInterval(this.timer);
    await this.running.catch(() => {});
  }
}
