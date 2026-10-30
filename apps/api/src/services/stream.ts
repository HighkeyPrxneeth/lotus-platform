import type { Request, Response } from "express";
import { sendError } from "../http/errors.ts";
import type { ActivityItem, ActivityLog } from "./activity.ts";

export interface StreamOptions {
  activity: ActivityLog;
  status: () => Promise<unknown>;
  heartbeatMs: number;
  maxClients?: number;
}

/**
 * Server-Sent Events for the ledger feed. Each client gets a `status` event on connect
 * and after new activity, an `activity` event per committed transaction (with the block
 * number as the event id, so a reconnect resumes from Last-Event-ID), and a comment
 * line every `heartbeatMs`. Closing a connection releases its timer and subscription.
 */
export class LedgerStream {
  private readonly clients = new Set<() => void>();
  private readonly options: Required<StreamOptions>;

  constructor(options: StreamOptions) {
    this.options = { maxClients: 200, ...options };
  }

  get size() {
    return this.clients.size;
  }

  handle = (req: Request, res: Response) => {
    if (this.clients.size >= this.options.maxClients)
      return sendError(res, 503, "STREAM_LIMIT", "Too many live connections. Retry shortly.");
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.write("retry: 5000\n\n");

    let statusPending = false;
    const sendStatus = async () => {
      if (statusPending) return;
      statusPending = true;
      try {
        const status = await this.options.status();
        if (!res.writableEnded) res.write(`event: status\ndata: ${JSON.stringify(status)}\n\n`);
      } catch {
        // A failed status read is skipped; the next activity or reconnect retries it.
      } finally {
        statusPending = false;
      }
    };
    const sendActivity = (item: ActivityItem) => {
      res.write(`id: ${item.block}\nevent: activity\ndata: ${JSON.stringify(item)}\n\n`);
    };

    const lastEventId = Number(req.get("last-event-id"));
    if (Number.isSafeInteger(lastEventId))
      for (const item of this.options.activity.after(lastEventId)) sendActivity(item);
    void sendStatus();

    const unsubscribe = this.options.activity.subscribe((item) => {
      sendActivity(item);
      void sendStatus();
    });
    const heartbeat = setInterval(
      () => res.write(`: heartbeat ${Date.now()}\n\n`),
      this.options.heartbeatMs,
    );
    const cleanup = () => {
      clearInterval(heartbeat);
      unsubscribe();
      this.clients.delete(close);
    };
    const close = () => {
      cleanup();
      res.end();
    };
    this.clients.add(close);
    // The response closes when the client disconnects or when closeAll() ends it.
    res.on("close", cleanup);
  };

  /** Ends every open stream so the HTTP server can shut down. */
  closeAll() {
    for (const close of [...this.clients]) close();
  }
}
