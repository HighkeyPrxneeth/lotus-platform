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

const STORAGE_KEY = "lotus.theme";
const CONTRAST_KEY = "lotus.contrast";
const TEXT_KEY = "lotus.text-size";

interface ThemeContextValue {
  choice: ThemeChoice;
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

function readFlag(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeFlag(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Not persisted; the in-memory value still applies for this visit.
  }
}

function systemTheme(): ResolvedTheme {
  return typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [choice, setChoiceState] = useState<ThemeChoice>(readChoice);
  const [system, setSystem] = useState<ResolvedTheme>(systemTheme);
  const [contrast, setContrastState] = useState(() => readFlag(CONTRAST_KEY) === "more");
  const [textSize, setTextSizeState] = useState<TextSize>(() =>
    readFlag(TEXT_KEY) === "large" ? "large" : "default",
  );

  useEffect(() => {
    const query = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!query) return;
    const onChange = () => setSystem(query.matches ? "dark" : "light");
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  const resolved: ResolvedTheme = choice === "system" ? system : choice;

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

  const value = useMemo(
    () => ({ choice, resolved, setChoice, contrast, setContrast, textSize, setTextSize }),
    [choice, resolved, setChoice, contrast, setContrast, textSize, setTextSize],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used inside <ThemeProvider>.");
  return context;
}
