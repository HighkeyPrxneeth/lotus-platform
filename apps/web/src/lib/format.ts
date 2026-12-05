/**
 * Display formatting for dates, times and numbers, in the browser's language. Ledger times are Unix
 * seconds (seconds since 1 January 1970); API process times are milliseconds.
 */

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

/** "4 Dec 2026" (in the reader's own date style) from Unix seconds. */
export const formatDate = (seconds: number) => dateFormat.format(new Date(seconds * 1000));
/** The same date style from milliseconds. */
export const formatDateMs = (ms: number) => dateFormat.format(new Date(ms));
/** Hours and minutes from milliseconds. */
export const formatTimeMs = (ms: number) => timeFormat.format(new Date(ms));
/** Day, month and time from milliseconds. */
export const formatDateTimeMs = (ms: number) => dateTimeFormat.format(new Date(ms));

/** Formats bigint-like decimal strings and numbers with locale grouping. */
export function formatQuantity(value: string | number | bigint): string {
  // Quantities arrive as decimal strings so that very large values keep every digit; BigInt keeps
  // them exact. A string that is not a whole number makes BigInt throw, and is shown as it is.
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

/** The current time in Unix seconds, the unit the ledger uses. */
export const nowSeconds = () => Math.floor(Date.now() / 1000);

/** Unix seconds at the last second of a calendar day such as "2027-03-31", in local time. */
export const endOfDay = (date: string) => Math.floor(new Date(`${date}T23:59:59`).getTime() / 1000);

/** True from the expiry second onward. */
export const isExpired = (expirySeconds: number, now = nowSeconds()) => expirySeconds <= now;
