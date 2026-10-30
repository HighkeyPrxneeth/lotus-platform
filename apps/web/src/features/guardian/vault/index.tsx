import { KeyRound } from "lucide-react";
import { ScreenPlaceholder } from "@/features/patient/ScreenPlaceholder";

export default function GuardianVaultScreen() {
  return (
    <ScreenPlaceholder
      title="Guardian share"
      description="One share of a patient's recovery secret, encrypted on this browser."
      icon={<KeyRound aria-hidden />}
      purpose="Unlocks the share you hold so you can hand it back to the patient during recovery. It contains no medicine list."
    />
  );
}
