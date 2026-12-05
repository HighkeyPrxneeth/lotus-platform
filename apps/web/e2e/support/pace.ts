/**
 * Keeps the browser journeys under the API's rate limit. The API allows 300 requests a minute per
 * address, and everything here comes from one address. Each request is counted, so a long run can
 * pause instead of tripping the limit.
 */
const LIMIT = 200;
/** A minute plus a second of margin. */
const WINDOW_MS = 61_000;
/** When each counted request was sent, oldest first. */
const requestTimes: number[] = [];

/** Requests sent within the last window; older ones are forgotten. */
const requestsInWindow = () => {
  const since = Date.now() - WINDOW_MS;
  while (requestTimes.length && requestTimes[0]! < since) requestTimes.shift();
  return requestTimes.length;
};

export const countRequest = () => void requestTimes.push(Date.now());

/** Waits, a second at a time, until the last minute's requests are back under the limit. */
export async function waitForRateLimitRoom() {
  while (requestsInWindow() > LIMIT) await new Promise((done) => setTimeout(done, 1000));
}
