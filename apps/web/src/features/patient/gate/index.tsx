// The vault gate: what a patient sees before their vault is open. A first visit gets the intro
// cards and then the create screen; a returning patient gets the unlock screen.
import { useState } from "react";
import { useVault } from "../vault-context";
import { CreateVault } from "./CreateVault";
import { Onboarding } from "./Onboarding";
import { UnlockVault } from "./UnlockVault";

/** What a patient sees before the vault is open: first-run explanation, creation or unlock. */
export function VaultGate() {
  const { status } = useVault();
  const [stage, setStage] = useState<"intro" | "create">("intro");
  if (status === "locked") return <UnlockVault />;
  return stage === "intro" ? (
    <Onboarding onDone={() => setStage("create")} />
  ) : (
    <CreateVault onBack={() => setStage("intro")} />
  );
}
