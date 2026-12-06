// The frame around every /guardian screen. A guardian is someone a patient trusts to keep one piece
// of their recovery key; this small app stores that piece on the guardian's own device.
import { KeyRound, ScanLine } from "lucide-react";
import { Link, Outlet } from "react-router";
import { Logo, ThemeToggle } from "@/design";
import { GuardianProvider } from "@/features/guardian/use-guardian";
import { PhoneFrame, type FrameTab } from "../PhoneFrame";

const tabs: FrameTab[] = [
  { to: "/guardian", label: "My share", icon: <KeyRound aria-hidden />, end: true },
  { to: "/guardian/accept", label: "Accept", icon: <ScanLine aria-hidden /> },
];

/** Frame for guardians: people who hold one recovery share for a patient. No account needed. */
export default function GuardianShell() {
  return (
    <GuardianProvider>
      <PhoneFrame
        tabs={tabs}
        tabsLabel="Guardian"
        header={
          <>
            <Link to="/" aria-label="LOTUS home" className="rounded-md">
              <Logo />
            </Link>
            <span className="text-sm text-fg-subtle">Guardian</span>
            <div className="ml-auto">
              <ThemeToggle />
            </div>
          </>
        }
      >
        <Outlet />
      </PhoneFrame>
    </GuardianProvider>
  );
}
