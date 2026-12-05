// Protections applied to every request: security headers, including a Content Security
// Policy that tells the browser which sources a page may load from, and a simple
// per-address rate limit.
import type { RequestHandler } from "express";
import { sendError } from "./errors.ts";

/** Each line allows one kind of resource; anything not listed is blocked by the browser. */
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
  // No other site may show these pages inside a frame (stops click-jacking).
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

/**
 * nosniff: the browser must trust the declared content type instead of guessing it.
 * no-referrer: links out of the app never reveal which page they came from.
 * no-store: no browser or proxy keeps a copy, because answers can hold private data. This also
 * covers the web app's files; web.ts relaxes it for HTML pages and the hashed bundles in assets/.
 */
export const securityHeaders: RequestHandler = (_req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
    "Content-Security-Policy": CONTENT_SECURITY_POLICY,
  });
  next();
};

/**
 * Fixed-window limit per client address: at most `limit` requests in each `windowMs`
 * window, counted from the client's first request in it. The map is pruned so it cannot
 * grow unbounded.
 */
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
    // Only when the map is too big: forget clients whose window has already ended.
    if (counters.size > maxClients)
      for (const [client, counter] of counters)
        if (now - counter.start > windowMs) counters.delete(client);
    if (entry.count > limit)
      return sendError(res, 429, "RATE_LIMIT", "Too many requests. Try again shortly.");
    next();
  };
}
