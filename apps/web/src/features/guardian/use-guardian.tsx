// The guardian app's state: whether this browser keeps a guardian share (one piece of someone
// else's patient secret), and the share itself while it is unlocked.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useIdleTimer } from "@/features/patient/vault-context";
import { hasHeldShare, type HeldShare } from "@/lib/patient/guardian-vault";

interface GuardianContextValue {
  /** Whether an encrypted share is saved on this browser. Null until the store has been read. */
  hasStoredShare: boolean | null;
  /** The decrypted share, only while unlocked. */
  heldShare: HeldShare | null;
  /** Shows a share that was just accepted or unlocked. */
  open: (share: HeldShare) => void;
  /** Forgets the decrypted share; the encrypted copy stays saved. */
  lock: () => void;
  /** Called after the saved share is deleted. */
  forget: () => void;
}

const GuardianContext = createContext<GuardianContextValue | null>(null);

/** Holds the decrypted share in memory only while unlocked, with the same idle lock as a patient. */
export function GuardianProvider({ children }: { children: ReactNode }) {
  const [hasStoredShare, setHasStoredShare] = useState<boolean | null>(null);
  const [heldShare, setHeldShare] = useState<HeldShare | null>(null);
  useEffect(() => {
    hasHeldShare()
      .then(setHasStoredShare)
      .catch(() => setHasStoredShare(false));
  }, []);
  const lock = useCallback(() => setHeldShare(null), []);
  useIdleTimer(Boolean(heldShare), lock);
  const value = useMemo(
    () => ({
      hasStoredShare,
      heldShare,
      lock,
      open: (share: HeldShare) => {
        setHeldShare(share);
        setHasStoredShare(true);
      },
      forget: () => {
        setHeldShare(null);
        setHasStoredShare(false);
      },
    }),
    [heldShare, lock, hasStoredShare],
  );
  return <GuardianContext.Provider value={value}>{children}</GuardianContext.Provider>;
}

export function useGuardian() {
  const value = useContext(GuardianContext);
  if (!value) throw new Error("useGuardian must be used inside GuardianProvider.");
  return value;
}
