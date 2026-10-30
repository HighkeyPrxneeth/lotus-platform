import { LifeBuoy } from "lucide-react";
import { ScreenPlaceholder } from "../ScreenPlaceholder";

export default function RecoveryScreen() {
  return (
    <ScreenPlaceholder
      title="Recovery"
      description="Restore your vault with two guardian shares."
      icon={<LifeBuoy aria-hidden />}
      purpose="Combines two of your three guardian shares with your encrypted backup to restore your history."
    />
  );
}
