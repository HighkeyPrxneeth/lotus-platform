// The patient app's hold on its vault: the encrypted wallet kept in this browser (IndexedDB) that
// stores the patient secret, prescriptions and receipts. This file tracks whether the vault exists
// and is open, the chosen language, and offers the only safe ways to change the wallet.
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

/**
 * - loading: still asking IndexedDB whether a vault exists.
 * - absent: no vault on this browser yet.
 * - locked: a vault exists, but its passphrase key is not in memory.
 * - unlocked: the wallet is decrypted and open.
 */
type VaultStatus = "loading" | "absent" | "locked" | "unlocked";

/** The counter code on screen in the Code tab (see ShownCodeCard), with when it stops being valid. */
export interface ShownCode {
  code: CounterCode;
  permitId: string;
  expiresAt: number;
}

/** The patient's `t`: looks up a message in the language the patient chose. */
export type Translate = (key: MessageKey, values?: Record<string, string | number>) => string;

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
  /**
   * Runs one wallet change at a time against the latest wallet. `step` may do async work (such as
   * encryption) and must save the new wallet itself; it returns the new wallet plus any value the
   * caller wants back.
   */
  transact: <T>(step: (wallet: Wallet) => Promise<[Wallet, T]>) => Promise<T>;
  /**
   * The simple form of `transact`: `change` is a plain function from the old wallet to the new one,
   * and the new wallet is saved for you (only when it is a different object).
   */
  update: (change: (wallet: Wallet) => Wallet) => Promise<void>;
  /**
   * The code on screen, kept here rather than in the Code tab so leaving the tab doesn't throw it
   * away. Every new code uses up ("burns") the next index, the counter that makes each code's
   * commitment different, so a thrown-away code wastes one.
   */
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
  // A ref as well as state: queued changes run later, and must start from the newest wallet rather
  // than the one that existed when they were queued.
  const latestWallet = useRef<Wallet | null>(null);
  // The tail of a promise chain. Each wallet change waits for the one before it to finish.
  const writeQueue = useRef<Promise<unknown>>(Promise.resolve());

  // Makes `next` the open wallet. Create and unlock call this once they have decrypted a wallet;
  // recovery calls it from outside (as `adopt`) because restoreBackup has already stored the wallet.
  const adopt = useCallback((next: Wallet) => {
    latestWallet.current = next;
    setWallet(next);
    setStatus("unlocked");
    setIdleLocked(false);
    setStoredLanguage(next.language);
    // Asks the browser not to clear this site's storage when space runs low: the vault lives there.
    navigator.storage?.persist?.().catch(() => undefined);
  }, []);

  useEffect(() => {
    let stillMounted = true;
    hasVault()
      .catch(() => false)
      .then((exists) => {
        if (stillMounted) setStatus(exists ? "locked" : "absent");
      });
    return () => {
      stillMounted = false;
      // Leaving the patient app forgets the passphrase key.
      lockVault();
    };
  }, []);

  const lock = useCallback((reason?: "idle") => {
    lockVault();
    latestWallet.current = null;
    setWallet(null);
    setShownCode(null);
    setIdleLocked(reason === "idle");
    setStatus("locked");
  }, []);

  const transact = useCallback(
    <T,>(step: (current: Wallet) => Promise<[Wallet, T]>): Promise<T> => {
      const task = writeQueue.current.then(async () => {
        if (!latestWallet.current) throw new TextError("errLocked");
        const [next, value] = await step(latestWallet.current);
        // The vault may have been locked while the step ran. A locked vault stays empty.
        if (latestWallet.current) {
          latestWallet.current = next;
          setWallet(next);
        }
        return value;
      });
      // The next change waits for this one to finish, whether it succeeds or not: a failure is
      // reported to this caller (through `task`) but must not break the chain for everyone after.
      writeQueue.current = task.catch(() => undefined);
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
      // The language also lives in the wallet, so it follows the vault into a backup.
      if (latestWallet.current) void update((current) => ({ ...current, language: next }));
    },
    [update],
  );

  const create = useCallback(
    async (passphrase: string) => adopt(await createVault(passphrase, newWallet(language))),
    [language, adopt],
  );

  const unlock = useCallback(
    async (passphrase: string) => adopt(await unlockVault(passphrase)),
    [adopt],
  );

  useIdleTimer(status === "unlocked", () => lock("idle"));

  // Screen readers and the browser's own text handling read the page language from <html lang>.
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
      adopt,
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
      adopt,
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
  // Always calls the newest `onIdle` without restarting the timer when the caller re-renders.
  const callback = useRef(onIdle);
  callback.current = onIdle;
  useEffect(() => {
    if (!active) return;
    let deadline = Date.now() + idleMs;
    let timer: ReturnType<typeof setTimeout>;
    const expire = () => callback.current();
    const startTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(expire, deadline - Date.now());
    };
    const onActivity = () => {
      deadline = Date.now() + idleMs;
      startTimer();
    };
    const checkOnWake = () => {
      if (document.visibilityState === "visible" && Date.now() >= deadline) expire();
    };
    startTimer();
    const events = ["pointerdown", "keydown", "touchstart", "scroll"] as const;
    for (const event of events) window.addEventListener(event, onActivity, { passive: true });
    document.addEventListener("visibilitychange", checkOnWake);
    window.addEventListener("focus", checkOnWake);
    return () => {
      clearTimeout(timer);
      for (const event of events) window.removeEventListener(event, onActivity);
      document.removeEventListener("visibilitychange", checkOnWake);
      window.removeEventListener("focus", checkOnWake);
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

/** Returns `t`, the translate function for the patient's language (hence the short name). */
export function useT(): Translate {
  const { language } = useVault();
  return useCallback(
    (key: MessageKey, values?: Record<string, string | number>) => t(key, language, values),
    [language],
  );
}

/**
 * Failure text in the patient's language. A TextError carries a message key and is translated
 * here. Any other error shows its message as it is: API errors arrive in English and stay that
 * way, and a few screens throw a plain Error whose text they have already translated.
 */
export function useErrorText() {
  const translate = useT();
  return (failure: unknown) =>
    failure instanceof TextError ? translate(failure.key) : errorMessage(failure);
}
