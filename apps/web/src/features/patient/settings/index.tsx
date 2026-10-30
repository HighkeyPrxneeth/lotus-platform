import { Settings } from "lucide-react";
import { ScreenPlaceholder } from "../ScreenPlaceholder";

export default function SettingsScreen() {
  return (
    <ScreenPlaceholder
      title="Settings"
      description="Language, notifications, guardians and backup."
      icon={<Settings aria-hidden />}
      purpose="Manages your vault passphrase, language, recall notifications, guardians and encrypted backup."
    />
  );
}
