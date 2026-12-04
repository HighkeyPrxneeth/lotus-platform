/**
 * The live ledger stream behind the web app's indicator: one long-lived HTTP response per
 * browser, using Server-Sent Events (a format where the server keeps writing small text
 * events to an open response, and the browser reconnects by itself when it drops).
 */
import type { Request, Response } from "express";
import { sendError } from "../http/errors.ts";
import type { ActivityItem, ActivityLog } from "./activity.ts";

interface StreamOptions {
  activity: ActivityLog;
  status: () => Promise<unknown>;
  heartbeatMs: number;
  maxClients?: number;
}

/** Starts the event stream and asks the browser to wait 5 s before reconnecting. */
function openEventStream(res: Response) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-store",
    Connection: "keep-alive",
    // Tells an nginx proxy not to hold events back in its buffer.
    "X-Accel-Buffering": "no",
  });
  res.write("retry: 5000\n\n");
}

/** One activity event. Its id is the block number, which the browser sends back on reconnect. */
function writeActivity(res: Response, item: ActivityItem) {
  res.write(`id: ${item.block}\nevent: activity\ndata: ${JSON.stringify(item)}\n\n`);
}

/**
 * Returns a function that sends one connection a fresh `status` event. While a status read
 * is still running, further calls do nothing, so a burst of commits causes one read.
 */
function statusSender(res: Response, readStatus: () => Promise<unknown>) {
  let statusPending = false;
  return async () => {
    if (statusPending) return;
    statusPending = true;
    try {
      const status = await readStatus();
      if (!res.writableEnded) res.write(`event: status\ndata: ${JSON.stringify(status)}\n\n`);
    } catch {
      // A failed status read is skipped; the next activity or reconnect retries it.
    } finally {
      statusPending = false;
    }
  };
}

/**
 * Server-Sent Events for the ledger feed. Each client gets a `status` event on connect
 * and after new activity, an `activity` event per committed transaction (with the block
 * number as the event id, so a reconnect resumes from Last-Event-ID), and a comment
 * line every `heartbeatMs`. Closing a connection releases its timer and subscription.
 */
export class LedgerStream {
  /** A function per open connection that ends it. */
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
    openEventStream(res);
    const sendStatus = statusSender(res, () => this.options.status());

    // A reconnecting browser sends the last block it saw; send what it missed since then.
    const lastEventId = Number(req.get("last-event-id"));
    if (Number.isSafeInteger(lastEventId))
      for (const item of this.options.activity.after(lastEventId)) writeActivity(res, item);
    void sendStatus();

    const unsubscribe = this.options.activity.subscribe((item) => {
      writeActivity(res, item);
      void sendStatus();
    });
    // A comment line now and then keeps proxies from closing a quiet connection.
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
