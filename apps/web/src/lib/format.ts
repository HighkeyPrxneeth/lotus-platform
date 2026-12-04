/** Display formatting. Ledger times are Unix seconds; API process times are milliseconds. */

const dateFormat = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
});
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const numberFormat = new Intl.NumberFormat();

export const formatDate = (seconds: number) => dateFormat.format(new Date(seconds * 1000));
export const formatDateMs = (ms: number) => dateFormat.format(new Date(ms));
export const formatTimeMs = (ms: number) => timeFormat.format(new Date(ms));
export const formatDateTimeMs = (ms: number) => dateTimeFormat.format(new Date(ms));

/** Formats bigint-like decimal strings and numbers with locale grouping. */
export function formatQuantity(value: string | number | bigint): string {
  try {
    return numberFormat.format(typeof value === "string" ? BigInt(value) : value);
  } catch {
    return String(value);
  }
}

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

/** "just now", "3 min ago", "yesterday"… from a millisecond timestamp. */
export function formatRelativeMs(ms: number, now = Date.now()): string {
  const seconds = Math.round((ms - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 10) return "just now";
  if (abs < 60) return relative.format(seconds, "second");
  if (abs < 3600) return relative.format(Math.round(seconds / 60), "minute");
  if (abs < 86_400) return relative.format(Math.round(seconds / 3600), "hour");
  return relative.format(Math.round(seconds / 86_400), "day");
}

export const nowSeconds = () => Math.floor(Date.now() / 1000);

/** Unix seconds at the last second of a calendar day such as "2027-03-31", in local time. */
export const endOfDay = (date: string) => Math.floor(new Date(`${date}T23:59:59`).getTime() / 1000);

export const isExpired = (expirySeconds: number, now = nowSeconds()) => expirySeconds <= now;
