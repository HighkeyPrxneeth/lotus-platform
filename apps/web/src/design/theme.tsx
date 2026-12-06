// Theme settings for the whole app: light, dark or follow the system, high contrast and larger
// text. ThemeProvider remembers the choices in localStorage and writes them onto <html> as data
// attributes (data-theme, data-contrast, data-text), which tokens.css and styles.css respond to.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type ThemeChoice = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";
export type TextSize = "default" | "large";

// localStorage keys. Each holds a value only when it differs from the default; public/theme-init.js
// reads the theme key too, before React starts.
const STORAGE_KEY = "lotus.theme";
const CONTRAST_KEY = "lotus.contrast";
const TEXT_KEY = "lotus.text-size";

interface ThemeContextValue {
  /** What the person picked, which may be "system". */
  choice: ThemeChoice;
  /** The theme actually shown: the choice, or the system's setting when the choice is "system". */
  resolved: ResolvedTheme;
  setChoice: (choice: ThemeChoice) => void;
  /** High contrast: black on white (or white on black), strong edges, no tints. */
  contrast: boolean;
  setContrast: (on: boolean) => void;
  /** Larger text for the reading areas of the patient app and the console. */
  textSize: TextSize;
  setTextSize: (size: TextSize) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

// Storage can throw in private windows or when site data is blocked; the theme still works,
// it just is not remembered.
function readChoice(): ThemeChoice {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  } catch {
    return "system";
  }
}

function writeChoice(choice: ThemeChoice) {
  try {
    if (choice === "system") localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    // Not persisted; the in-memory choice still applies for this visit.
  }
}

/** Reads a contrast or text size setting; null when unset or unreadable. */
function readFlag(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Saves a contrast or text size setting; null removes it, which means the default. */
function writeFlag(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Not persisted; the in-memory value still applies for this visit.
  }
}

/** The operating system's light or dark setting (light where it cannot be read, as in tests). */
function systemTheme(): ResolvedTheme {
  return typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

/** Holds the theme settings for everything inside it. Mounted once in app/providers.tsx. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [choice, setChoiceState] = useState<ThemeChoice>(readChoice);
  const [system, setSystem] = useState<ResolvedTheme>(systemTheme);
  const [contrast, setContrastState] = useState(() => readFlag(CONTRAST_KEY) === "more");
  const [textSize, setTextSizeState] = useState<TextSize>(() =>
    readFlag(TEXT_KEY) === "large" ? "large" : "default",
  );

  // Follow the system setting live, so "system" switches when the phone goes into dark mode.
  useEffect(() => {
    const query = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!query) return;
    const onChange = () => setSystem(query.matches ? "dark" : "light");
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  const resolved: ResolvedTheme = choice === "system" ? system : choice;

  // Write the settings onto <html>, where the CSS in tokens.css and styles.css picks them up.
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolved;
    root.style.colorScheme = resolved;
  }, [resolved]);

  useEffect(() => {
    const root = document.documentElement;
    if (contrast) root.dataset.contrast = "more";
    else delete root.dataset.contrast;
    if (textSize === "large") root.dataset.text = "large";
    else delete root.dataset.text;
  }, [contrast, textSize]);

  const setChoice = useCallback((next: ThemeChoice) => {
    writeChoice(next);
    setChoiceState(next);
  }, []);

  const setContrast = useCallback((on: boolean) => {
    writeFlag(CONTRAST_KEY, on ? "more" : null);
    setContrastState(on);
  }, []);

  const setTextSize = useCallback((size: TextSize) => {
    writeFlag(TEXT_KEY, size === "large" ? "large" : null);
    setTextSizeState(size);
  }, []);

  // Memoized so components reading the theme re-render only when a setting changes.
  const value = useMemo(
    () => ({ choice, resolved, setChoice, contrast, setContrast, textSize, setTextSize }),
    [choice, resolved, setChoice, contrast, setContrast, textSize, setTextSize],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** The current theme settings and their setters. Throws outside <ThemeProvider>. */
export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used inside <ThemeProvider>.");
  return context;
}
