/**
 * Patient-facing text in English and three regional languages (Hindi, Kannada, Telugu). Only the
 * patient app is translated; the staff console and the guardian pages are in English.
 */
import { en, type MessageKey } from "./messages/en";
import { hi } from "./messages/hi";
import { kn } from "./messages/kn";
import { te } from "./messages/te";

/** Each language's code and its name written in that language, as people look for it. */
export const LANGUAGES = { en: "English", hi: "हिन्दी", kn: "ಕನ್ನಡ", te: "తెలుగు" } as const;
export type Language = keyof typeof LANGUAGES;

/** The languages as options for a select menu. */
export const languageOptions = Object.entries(LANGUAGES).map(([value, label]) => ({
  value,
  label,
}));
export type { MessageKey };

/** Every message in every language. */
export const catalogs: Record<Language, Record<MessageKey, string>> = { en, hi, kn, te };

/** Whether a stored value names a supported language. */
export const isLanguage = (value: string | null): value is Language =>
  value !== null && Object.hasOwn(LANGUAGES, value);

/** Looks a message up, filling `{name}` placeholders from `values`. */
export function t(
  key: MessageKey,
  language: Language = "en",
  values?: Record<string, string | number>,
): string {
  const template = catalogs[language][key];
  if (!values) return template;
  // Each {name} is replaced by values.name; a placeholder with no value is left as it is.
  return template.replace(/\{(\w+)\}/g, (match, name: string) => String(values[name] ?? match));
}

/** A failure the patient app can show in the patient's language. Its message stays in English. */
export class TextError extends Error {
  readonly key: MessageKey;

  constructor(key: MessageKey) {
    super(en[key]);
    this.key = key;
  }
}

/** "3 minutes ago" in the patient's language. */
export function relativeTime(ms: number, language: Language, now = Date.now()): string {
  const format = new Intl.RelativeTimeFormat(language, { numeric: "auto" });
  const seconds = Math.round((ms - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return format.format(0, "minute");
  if (abs < 3600) return format.format(Math.round(seconds / 60), "minute");
  if (abs < 86_400) return format.format(Math.round(seconds / 3600), "hour");
  return format.format(Math.round(seconds / 86_400), "day");
}

/** A clock time today, or a date and time for anything older. */
export function clockTime(ms: number, language: Language, now = Date.now()): string {
  const today = new Date(ms).toDateString() === new Date(now).toDateString();
  return new Intl.DateTimeFormat(language, {
    hour: "numeric",
    minute: "2-digit",
    ...(today ? {} : { day: "numeric", month: "short" }),
  }).format(new Date(ms));
}

/** A calendar date in the patient's language, from Unix seconds. */
export const dateIn = (seconds: number, language: Language) =>
  new Intl.DateTimeFormat(language, { day: "numeric", month: "short", year: "numeric" }).format(
    new Date(seconds * 1000),
  );
