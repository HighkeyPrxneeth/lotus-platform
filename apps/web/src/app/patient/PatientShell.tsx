import { Home, Pill, QrCode, Settings } from "lucide-react";
import { Link, NavLink, Outlet } from "react-router";
import { Logo, ThemeToggle, cn } from "@/design";

export const patientTabs = [
  { to: "/patient", label: "Home", icon: <Home />, end: true },
  { to: "/patient/medicines", label: "Medicines", icon: <Pill />, end: false },
  { to: "/patient/code", label: "Code", icon: <QrCode />, end: false },
  { to: "/patient/settings", label: "Settings", icon: <Settings />, end: false },
] as const;

/**
 * Phone-first frame for the patient app: compact header, a single centered column and a bottom
 * tab bar that respects the home-indicator safe area. On wider screens the tabs move to the header.
 */
export default function PatientShell() {
  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <header className="sticky top-0 z-30 border-b border-border/70 bg-bg/85 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-2xl items-center gap-3 px-4">
          <Link to="/patient" aria-label="Patient home" className="rounded-md">
            <Logo />
          </Link>
          <nav aria-label="Patient" className="ml-4 hidden items-center gap-1 md:flex">
            {patientTabs.map((tab) => (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.end}
                className={({ isActive }) =>
                  cn(
                    "rounded-md px-2.5 py-1.5 text-base text-fg-muted transition-colors hover:text-fg",
                    isActive && "bg-surface-2 text-fg",
                  )
                }
              >
                {tab.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main
        id="main"
        className="mx-auto w-full max-w-2xl flex-1 px-4 pt-6 pb-[calc(88px+env(safe-area-inset-bottom))] md:pb-12"
      >
        <Outlet />
      </main>

      <nav
        aria-label="Patient"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        <ul className="mx-auto grid h-16 max-w-md grid-cols-4">
          {patientTabs.map((tab) => (
            <li key={tab.to}>
              <NavLink
                to={tab.to}
                end={tab.end}
                className={({ isActive }) =>
                  cn(
                    "flex h-full flex-col items-center justify-center gap-1 text-xs font-medium text-fg-subtle transition-colors [&_svg]:size-[22px]",
                    isActive && "text-accent-text",
                  )
                }
              >
                {tab.icon}
                {tab.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
