/**
 * Haptic feedback. Each pattern has one meaning, and it always comes with a visible state, so the
 * interface never depends on feeling it. Phones that support the Vibration API (Android browsers)
 * play the patterns; elsewhere `haptic` does nothing. People can switch haptics off in Settings.
 */
export type HapticKind =
  "tap" | "selection" | "tick" | "success" | "warning" | "error" | "heavy" | "commit";

/** Vibration patterns in milliseconds: on, off, on, … */
const HAPTIC_PATTERNS: Record<HapticKind, number | number[]> = {
  tap: 8,
  selection: 6,
  tick: 4,
  success: [14, 60, 30],
  warning: [30, 70, 30],
  error: [45, 40, 45, 40, 70],
  heavy: 45,
  commit: [10, 30, 10, 30, 60],
};

/** localStorage key: "off" when the person turned haptics off, absent otherwise. */
const STORAGE_KEY = "lotus.haptics";

/** Whether haptics are on (the default). Storage errors count as on. */
export function hapticsEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

/** Turns haptics on or off and remembers the choice on this device. */
export function setHapticsEnabled(on: boolean) {
  try {
    if (on) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, "off");
  } catch {
    // Not persisted; nothing else depends on it.
  }
}

/** Plays one pattern, if this device can vibrate and the person has not turned haptics off. */
export function haptic(kind: HapticKind) {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  if (!hapticsEnabled()) return;
  try {
    navigator.vibrate(HAPTIC_PATTERNS[kind]);
  } catch {
    // Some browsers throw when vibration is blocked by a permissions policy.
  }
}
