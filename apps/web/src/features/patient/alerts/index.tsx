import { BellRing } from "lucide-react";
import { ScreenPlaceholder } from "../ScreenPlaceholder";

export default function AlertsScreen() {
  return (
    <ScreenPlaceholder
      title="Recall alerts"
      description="What to do about a recall that affects you."
      icon={<BellRing aria-hidden />}
      purpose="Explains an affecting recall and lets you acknowledge it or report a side effect with an anonymous proof."
    />
  );
}
