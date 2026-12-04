/**
 * Feeds the public activity log on Fabric. After each successful command the chaincode emits
 * a LotusCommitted event; this file reads those events, from FireFly's event index or
 * straight from a peer, and turns each into an activity item.
 */
import { setTimeout as delay } from "node:timers/promises";
import type { ActivityItem, ActivityLog } from "../services/activity.ts";
import { toActivityItem } from "../services/activity.ts";
import type { FabricConnection } from "./fabric-connection.ts";
import type { FireFlyBlockchainEvent, FireFlyClient } from "./firefly.ts";

/** Who committed a request, as far as this API knows. Never includes payload data. */
export type CommitAttribution = (
  requestId: string,
  command: string,
  txId: string,
) => Promise<{ actorRole?: string; orgName?: string; at?: number }>;

/** The parts of a LotusCommitted chaincode event the feed reads: `{requestId, command, ...}`. */
interface CommittedPayload {
  requestId?: unknown;
  command?: unknown;
  actorRole?: unknown;
}

/** One committed command as an activity item, or null when the event is not a command commit. */
export async function activityFromCommit(
  commit: { txId: string; block: number; payload: CommittedPayload; at?: number },
  attribute: CommitAttribution,
): Promise<ActivityItem | null> {
  const { requestId, command, actorRole } = commit.payload;
  if (typeof requestId !== "string" || typeof command !== "string") return null;
  const known = await attribute(requestId, command, commit.txId);
  return toActivityItem({
    txId: commit.txId,
    block: commit.block,
    command,
    actorRole: typeof actorRole === "string" ? actorRole : known.actorRole,
    orgName: known.orgName,
    at: commit.at ?? known.at ?? Date.now(),
  });
}

/** The same for an event as FireFly indexed it; anything but a LotusCommitted event gives null. */
export function activityFromFireFly(event: FireFlyBlockchainEvent, attribute: CommitAttribution) {
  const block = Number(event.info?.blockNumber);
  const txId = event.info?.transactionId;
  if (event.name !== "LotusCommitted" || typeof txId !== "string" || !Number.isFinite(block))
    return Promise.resolve(null);
  const at = event.timestamp ? Date.parse(event.timestamp) : undefined;
  return activityFromCommit(
    { txId, block, payload: event.output ?? {}, at: Number.isFinite(at) ? at : undefined },
    attribute,
  );
}

/** Wait before reconnecting after the event source fails. */
const RETRY_MS = 5_000;
/** How often FireFly's event index is polled. */
const POLL_MS = 2_000;
/**
 * On each (re)connect to a peer, events from this many recent blocks are read again, so the
 * feed has history after a restart. The log keeps one item per transaction, so a repeat is
 * never listed twice.
 */
const REPLAY_BLOCKS = 500;

/**
 * Feeds committed LotusCommitted events into the activity log: from FireFly's indexed
 * blockchain events when FireFly is configured, otherwise from Fabric Gateway chaincode
 * events. Either source reconnects until the ledger closes.
 */
export class FabricActivitySource {
  private readonly controller = new AbortController();
  private readonly log: ActivityLog;
  private readonly connection: FabricConnection;
  private readonly firefly: FireFlyClient | null;
  private readonly attribute: CommitAttribution;
  private closeStream: (() => void) | null = null;
  private running: Promise<void> | null = null;

  constructor(options: {
    log: ActivityLog;
    connection: FabricConnection;
    firefly: FireFlyClient | null;
    attribute: CommitAttribution;
  }) {
    this.log = options.log;
    this.connection = options.connection;
    this.firefly = options.firefly;
    this.attribute = options.attribute;
  }

  /** Starts the background loop once; later calls do nothing. */
  start() {
    this.running ??= this.loop();
  }

  private get stopped() {
    return this.controller.signal.aborted;
  }

  private async loop() {
    let lastFailure = "";
    while (!this.stopped) {
      try {
        await (this.firefly ? this.pollFireFly(this.firefly) : this.followGateway());
      } catch (error) {
        const message = (error as Error).message;
        // Report each distinct outage once; the loop keeps retrying quietly.
        if (!this.stopped && message !== lastFailure)
          console.warn(`LOTUS: ledger activity feed unavailable (${message}); retrying.`);
        lastFailure = message;
      }
      await delay(RETRY_MS, undefined, { signal: this.controller.signal }).catch(() => {});
    }
  }

  private async pollFireFly(firefly: FireFlyClient) {
    while (!this.stopped) {
      for (const namespace of firefly.namespaces()) {
        const events = await firefly.recentCommits(namespace);
        const items = await Promise.all(
          events.map((event) => activityFromFireFly(event, this.attribute)),
        );
        // FireFly returns newest first; record oldest first so the log stays in block order.
        const commits = items.filter((item) => item !== null);
        for (const item of commits.sort((a, b) => a.block - b.block)) this.log.record(item);
      }
      await delay(POLL_MS, undefined, { signal: this.controller.signal }).catch(() => {});
    }
  }

  /**
   * Follows chaincode events straight from a peer through the Gateway. The event iterator
   * waits for new blocks, so this runs until the connection breaks or the source closes.
   */
  private async followGateway() {
    const height = await this.connection.height();
    const network = await this.connection.network(this.connection.config.publicReader);
    const events = await network.getChaincodeEvents(this.connection.config.chaincode, {
      startBlock: BigInt(Math.max(0, height - REPLAY_BLOCKS)),
    });
    this.closeStream = () => events.close();
    try {
      for await (const event of events) {
        if (event.eventName !== "LotusCommitted") continue;
        const payload = JSON.parse(Buffer.from(event.payload).toString()) as CommittedPayload;
        const item = await activityFromCommit(
          { txId: event.transactionId, block: Number(event.blockNumber), payload },
          this.attribute,
        );
        if (item) this.log.record(item);
      }
    } finally {
      this.closeStream = null;
      events.close();
    }
  }

  /** Stops the loop and the open event stream, and waits for the loop to finish. */
  async close() {
    this.controller.abort();
    this.closeStream?.();
    await this.running;
  }
}
