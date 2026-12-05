/**
 * localStorage access that never throws. Storage is unavailable in some private windows and when
 * site data is blocked; callers get the fallback and the app keeps working without persistence.
 */
export function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Saves a value; null removes the key. Failures are ignored. */
export function writeStored(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Not persisted; the in-memory state still applies for this visit.
  }
}
