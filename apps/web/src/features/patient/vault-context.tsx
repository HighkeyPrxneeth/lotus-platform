import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { errorMessage } from "@/lib/api/client";
import { isLanguage, t, TextError, type Language, type MessageKey } from "@/lib/i18n";
import { readStored, writeStored } from "@/lib/storage";
import {
  createVault,
  hasVault,
  lockVault,
  newWallet,
  saveVault,
  unlockVault,
  type CounterCode,
  type Wallet,
} from "@/lib/patient/vault";

const LANGUAGE_KEY = "lotus.language";
const IDLE_MS = 5 * 60_000;

export type VaultStatus = "loading" | "absent" | "locked" | "unlocked";

export interface ShownCode {
  code: CounterCode;
  permitId: string;
  expiresAt: number;
}

interface VaultContextValue {
  status: VaultStatus;
  wallet: Wallet | null;
  /** True when the last lock came from inactivity rather than the patient. */
  idleLocked: boolean;
  language: Language;
  setLanguage: (language: Language) => void;
  create: (passphrase: string) => Promise<void>;
  unlock: (passphrase: string) => Promise<void>;
  lock: (reason?: "idle") => void;
  /** Takes over a wallet that a recovery has already written to the store. */
  adopt: (wallet: Wallet) => void;
  /** Runs one wallet change at a time against the latest wallet. `step` must persist it. */
  transact: <T>(step: (wallet: Wallet) => Promise<[Wallet, T]>) => Promise<T>;
  update: (change: (wallet: Wallet) => Wallet) => Promise<void>;
  /** The code on screen, kept in memory so leaving the Code tab doesn't burn an index. */
  shownCode: ShownCode | null;
  setShownCode: (code: ShownCode | null) => void;
}

const VaultContext = createContext<VaultContextValue | null>(null);

export function VaultProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<VaultStatus>("loading");
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [idleLocked, setIdleLocked] = useState(false);
  const [shownCode, setShownCode] = useState<ShownCode | null>(null);
  const [language, setStoredLanguage] = useState<Language>(() => {
    const stored = readStored(LANGUAGE_KEY);
    return isLanguage(stored) ? stored : "en";
  });
  const latest = useRef<Wallet | null>(null);
  const line = useRef<Promise<unknown>>(Promise.resolve());

  const open = useCallback((next: Wallet) => {
    latest.current = next;
    setWallet(next);
    setStatus("unlocked");
    setIdleLocked(false);
    setStoredLanguage(next.language);
    navigator.storage?.persist?.().catch(() => undefined);
  }, []);

  useEffect(() => {
    let current = true;
    hasVault()
      .catch(() => false)
      .then((exists) => {
        if (current) setStatus(exists ? "locked" : "absent");
      });
    return () => {
      current = false;
      lockVault();
    };
  }, []);

  const lock = useCallback((reason?: "idle") => {
    lockVault();
    latest.current = null;
    setWallet(null);
    setShownCode(null);
    setIdleLocked(reason === "idle");
    setStatus("locked");
  }, []);

  const transact = useCallback(
    <T,>(step: (current: Wallet) => Promise<[Wallet, T]>): Promise<T> => {
      const task = line.current.then(async () => {
        if (!latest.current) throw new TextError("errLocked");
        const [next, value] = await step(latest.current);
        if (latest.current) {
          latest.current = next;
          setWallet(next);
        }
        return value;
      });
      line.current = task.catch(() => undefined);
      return task;
    },
    [],
  );

  const update = useCallback(
    (change: (current: Wallet) => Wallet) =>
      transact<void>(async (current) => {
        const next = change(current);
        if (next !== current) await saveVault(next);
        return [next, undefined];
      }),
    [transact],
  );

  const setLanguage = useCallback(
    (next: Language) => {
      writeStored(LANGUAGE_KEY, next);
      setStoredLanguage(next);
      if (latest.current) void update((current) => ({ ...current, language: next }));
    },
    [update],
  );

  const create = useCallback(
    async (passphrase: string) => open(await createVault(passphrase, newWallet(language))),
    [language, open],
  );

  const unlock = useCallback(
    async (passphrase: string) => open(await unlockVault(passphrase)),
    [open],
  );

  useIdleTimer(status === "unlocked", () => lock("idle"));

  useEffect(() => {
    document.documentElement.lang = language;
    return () => {
      document.documentElement.lang = "en";
    };
  }, [language]);

  const value = useMemo(
    () => ({
      status,
      wallet,
      idleLocked,
      language,
      setLanguage,
      create,
      unlock,
      lock,
      adopt: open,
      transact,
      update,
      shownCode,
      setShownCode,
    }),
    [
      status,
      wallet,
      idleLocked,
      language,
      setLanguage,
      create,
      unlock,
      lock,
      open,
      transact,
      update,
      shownCode,
    ],
  );
  return <VaultContext.Provider value={value}>{children}</VaultContext.Provider>;
}

/**
 * Locks after `IDLE_MS` without input. A deadline is compared on wake as well as by a timer,
 * because browsers suspend timers while a phone is asleep or the tab is in the background.
 */
export function useIdleTimer(active: boolean, onIdle: () => void, idleMs = IDLE_MS) {
  const callback = useRef(onIdle);
  callback.current = onIdle;
  useEffect(() => {
    if (!active) return;
    let deadline = Date.now() + idleMs;
    let timer: ReturnType<typeof setTimeout>;
    const expire = () => callback.current();
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(expire, deadline - Date.now());
    };
    const activity = () => {
      deadline = Date.now() + idleMs;
      arm();
    };
    const wake = () => {
      if (document.visibilityState === "visible" && Date.now() >= deadline) expire();
    };
    arm();
    const events = ["pointerdown", "keydown", "touchstart", "scroll"] as const;
    for (const event of events) window.addEventListener(event, activity, { passive: true });
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("focus", wake);
    return () => {
      clearTimeout(timer);
      for (const event of events) window.removeEventListener(event, activity);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("focus", wake);
    };
  }, [active, idleMs]);
}

export function useVault() {
  const value = useContext(VaultContext);
  if (!value) throw new Error("useVault must be used inside VaultProvider.");
  return value;
}

/** The unlocked wallet, for screens that only render behind the vault gate. */
export function useWallet(): Wallet {
  const { wallet } = useVault();
  if (!wallet) throw new Error("The vault is locked.");
  return wallet;
}

export function useT() {
  const { language } = useVault();
  return useCallback(
    (key: MessageKey, values?: Record<string, string | number>) => t(key, language, values),
    [language],
  );
}

/** Failure text in the patient's language. API errors arrive in English and stay that way. */
export function useErrorText() {
  const translate = useT();
  return (failure: unknown) =>
    failure instanceof TextError ? translate(failure.key) : errorMessage(failure);
}
