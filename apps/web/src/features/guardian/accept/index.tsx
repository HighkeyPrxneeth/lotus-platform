import { ScanLine } from "lucide-react";
import { ScreenPlaceholder } from "@/features/patient/ScreenPlaceholder";

export default function AcceptShareScreen() {
  return (
    <ScreenPlaceholder
      title="Accept a share"
      description="Receive a guardian handover from a patient."
      icon={<ScanLine aria-hidden />}
      purpose="Scans a patient's guardian handover code and stores the share encrypted with your own password."
    />
  );
}
