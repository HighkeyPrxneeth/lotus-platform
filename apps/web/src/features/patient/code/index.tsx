import { QrCode } from "lucide-react";
import { ScreenPlaceholder } from "../ScreenPlaceholder";

export default function CounterCodeScreen() {
  return (
    <ScreenPlaceholder
      title="Code"
      description="A one-time code for the pharmacy counter."
      icon={<QrCode aria-hidden />}
      purpose="Shows a single-use counter code as a large QR with a countdown. It reveals no identity and links to nothing else."
    />
  );
}
