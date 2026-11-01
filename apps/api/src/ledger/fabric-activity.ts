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

const RETRY_MS = 5_000;
const POLL_MS = 2_000;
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
        for (const item of items.filter((i) => i !== null).sort((a, b) => a.block - b.block))
          this.log.record(item);
      }
      await delay(POLL_MS, undefined, { signal: this.controller.signal }).catch(() => {});
    }
  }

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

  async close() {
    this.controller.abort();
    this.closeStream?.();
    await this.running;
  }
}
