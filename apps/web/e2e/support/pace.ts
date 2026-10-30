/**
 * The API allows 300 requests a minute per address, and everything here comes from one address.
 * Each request is counted, so a long run can pause instead of tripping the limit.
 */
const LIMIT = 200;
const WINDOW_MS = 61_000;
const hits: number[] = [];

const recent = () => {
  const since = Date.now() - WINDOW_MS;
  while (hits.length && hits[0]! < since) hits.shift();
  return hits.length;
};

export const countRequest = () => void hits.push(Date.now());

export async function settle() {
  while (recent() > LIMIT) await new Promise((done) => setTimeout(done, 1000));
}
