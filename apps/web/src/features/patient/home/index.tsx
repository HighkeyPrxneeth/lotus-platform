import { ShieldCheck } from "lucide-react";
import { ScreenPlaceholder } from "../ScreenPlaceholder";

export default function PatientHomeScreen() {
  return (
    <ScreenPlaceholder
      title="Home"
      description="Your recall status at a glance, checked privately on this device."
      icon={<ShieldCheck aria-hidden />}
      purpose="Shows whether any medicine you received is recalled, matched on this device against the public ledger feed."
    />
  );
}
