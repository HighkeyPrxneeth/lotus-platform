import type { RequestHandler } from "express";
import { sendError } from "./errors.ts";

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  // snarkjs proves in WebAssembly inside the patient's browser.
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

export const securityHeaders: RequestHandler = (_req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
    "Content-Security-Policy": CONTENT_SECURITY_POLICY,
  });
  next();
};

/** Fixed-window limit per client address. The map is pruned so it cannot grow unbounded. */
export function rateLimit({
  limit = 300,
  windowMs = 60_000,
  maxClients = 10_000,
} = {}): RequestHandler {
  const counters = new Map<string, { start: number; count: number }>();
  return (req, res, next) => {
    const key = req.ip ?? "unknown";
    const now = Date.now();
    const entry = counters.get(key) ?? { start: now, count: 0 };
    if (now - entry.start > windowMs) {
      entry.start = now;
      entry.count = 0;
    }
    entry.count++;
    counters.set(key, entry);
    if (counters.size > maxClients)
      for (const [client, counter] of counters)
        if (now - counter.start > windowMs) counters.delete(client);
    if (entry.count > limit)
      return sendError(res, 429, "RATE_LIMIT", "Too many requests. Try again shortly.");
    next();
  };
}
