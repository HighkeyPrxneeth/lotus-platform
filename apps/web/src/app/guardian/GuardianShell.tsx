import { KeyRound, ScanLine } from "lucide-react";
import { Link, NavLink, Outlet } from "react-router";
import { Logo, ThemeToggle, cn } from "@/design";

const tabs = [
  { to: "/guardian", label: "My share", icon: <KeyRound />, end: true },
  { to: "/guardian/accept", label: "Accept a share", icon: <ScanLine />, end: false },
];

/** Frame for guardians: people who hold one recovery share for a patient. No account needed. */
export default function GuardianShell() {
  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <header className="sticky top-0 z-30 border-b border-border/70 bg-bg/85 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-2xl items-center gap-3 px-4">
          <Link to="/" aria-label="LOTUS home" className="rounded-md">
            <Logo />
          </Link>
          <span className="hidden text-sm text-fg-subtle sm:inline">Guardian</span>
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </div>
        <nav aria-label="Guardian" className="mx-auto flex max-w-2xl gap-1 px-4 pb-2">
          {tabs.map((tab) => (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.end}
              className={({ isActive }) =>
                cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-base text-fg-muted transition-colors hover:text-fg [&_svg]:size-4",
                  isActive && "bg-surface-2 text-fg",
                )
              }
            >
              {tab.icon}
              {tab.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main
        id="main"
        className="mx-auto w-full max-w-2xl flex-1 px-4 pt-6 pb-[calc(32px+env(safe-area-inset-bottom))]"
      >
        <Outlet />
      </main>
    </div>
  );
}
