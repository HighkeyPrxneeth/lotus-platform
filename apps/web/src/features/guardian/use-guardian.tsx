import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useIdleTimer } from "@/features/patient/vault-context";
import { hasHeldShare, type HeldShare } from "@/lib/patient/guardian-vault";

interface GuardianContextValue {
  /** Null until the store has been read. */
  stored: boolean | null;
  held: HeldShare | null;
  open: (held: HeldShare) => void;
  lock: () => void;
  forget: () => void;
}

const GuardianContext = createContext<GuardianContextValue | null>(null);

/** Holds the decrypted share in memory only while unlocked, with the same idle lock as a patient. */
export function GuardianProvider({ children }: { children: ReactNode }) {
  const [stored, setStored] = useState<boolean | null>(null);
  const [held, setHeld] = useState<HeldShare | null>(null);
  useEffect(() => {
    hasHeldShare()
      .then(setStored)
      .catch(() => setStored(false));
  }, []);
  const lock = useCallback(() => setHeld(null), []);
  useIdleTimer(Boolean(held), lock);
  const value = useMemo(
    () => ({
      stored,
      held,
      lock,
      open: (next: HeldShare) => {
        setHeld(next);
        setStored(true);
      },
      forget: () => {
        setHeld(null);
        setStored(false);
      },
    }),
    [held, lock, stored],
  );
  return <GuardianContext.Provider value={value}>{children}</GuardianContext.Provider>;
}

export function useGuardian() {
  const value = useContext(GuardianContext);
  if (!value) throw new Error("useGuardian must be used inside GuardianProvider.");
  return value;
}
