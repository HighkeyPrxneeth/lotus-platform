// The frame around every /console page for signed-in staff. It checks the session, picks the
// sections the user's role may open, and lays out the sidebar, top bar, phone tab bar and the
// ⌘K command palette around the current section.
import { Lock, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { Button, Callout, EmptyState, Sheet, SheetContent, Skeleton, cn, toast } from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useLogout, useSession, useWorkspace } from "@/lib/api/queries";
import { LedgerStreamProvider } from "@/lib/ledger";
import { readStored, writeStored } from "@/lib/storage";
import { roleName } from "@/lib/roles";
import type { Role } from "@/lib/api/types";
import { CommandPalette, useCommandPaletteShortcut } from "./CommandPalette";
import { ConsoleTabBar } from "./ConsoleTabBar";
import { sectionsFor } from "./sections";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { useConsoleSection } from "./useConsoleSection";

/** localStorage key: "1" while the desktop sidebar is folded down to icons, absent otherwise. */
const COLLAPSED_KEY = "lotus.sidebar-collapsed";

/** True from the desktop breakpoint up; tablets get the icon rail, phones the tab bar. */
function useDesktop() {
  const query = "(min-width: 1024px)";
  // Where matchMedia is missing (the jsdom test browser), assume a desktop screen.
  const [desktop, setDesktop] = useState(
    () => typeof window === "undefined" || !window.matchMedia || window.matchMedia(query).matches,
  );
  useEffect(() => {
    const media = window.matchMedia?.(query);
    if (!media) return;
    const onChange = () => setDesktop(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return desktop;
}

/** Placeholder in the console's shape while the session check is in flight. */
function ShellSkeleton() {
  return (
    <div className="flex min-h-dvh bg-bg" aria-busy="true" aria-label="Loading the console">
      <div className="hidden w-60 shrink-0 border-r border-border p-3 lg:block">
        <Skeleton className="h-7 w-40" />
        <div className="mt-6 grid gap-2">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-7" />
          ))}
        </div>
      </div>
      <div className="flex-1">
        <div className="h-12 border-b border-border" />
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="mt-3 h-4 w-96 max-w-full" />
        </div>
      </div>
    </div>
  );
}

/** Shown when the session check itself fails, for example while the API is unreachable. */
function SessionError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg px-4">
      <Callout tone="danger" title="Can’t open the console" className="max-w-md">
        {message}
        <Button className="mt-3" size="sm" variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      </Callout>
    </div>
  );
}

/** The desktop and tablet sidebar column: full width, or a narrow icon rail. Hidden on phones. */
function SidebarColumn({ narrow, children }: { narrow: boolean; children: ReactNode }) {
  return (
    <aside
      className={cn(
        "hidden shrink-0 border-r border-border bg-surface transition-[width] duration-200 ease-out md:block",
        narrow ? "w-16" : "w-64",
      )}
    >
      <div className="sticky top-0 h-dvh">{children}</div>
    </aside>
  );
}

/** Banner above the section when the workspace (the user's records) failed to load. */
function WorkspaceError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Callout
      tone="danger"
      title="Couldn’t load your workspace"
      className="mb-6"
      action={
        <Button
          size="sm"
          variant="secondary"
          leadingIcon={<RotateCcw aria-hidden />}
          onClick={onRetry}
        >
          Retry
        </Button>
      }
    >
      {message}
    </Callout>
  );
}

/** Shown in place of a section the user's role may not open (reached by typing its address). */
function SectionNotAllowed({
  sectionLabel,
  role,
  onGoToOverview,
}: {
  sectionLabel: string | undefined;
  role: Role;
  onGoToOverview: () => void;
}) {
  return (
    <EmptyState
      bordered
      icon={<Lock aria-hidden />}
      title={`${sectionLabel} isn’t part of the ${roleName(role).toLowerCase()} workspace`}
      description="Your organization’s role decides which sections you can open."
      action={
        <Button variant="secondary" onClick={onGoToOverview}>
          Go to overview
        </Button>
      }
    />
  );
}

/** Staff console frame: session gate, role-aware sidebar, top bar, ⌘K palette and ledger stream. */
export default function ConsoleShell() {
  const session = useSession();
  const user = session.data?.user ?? null;
  const workspace = useWorkspace(Boolean(user));
  const logout = useLogout();
  const navigate = useNavigate();
  const location = useLocation();
  const section = useConsoleSection();
  const [collapsed, setCollapsed] = useState(() => readStored(COLLAPSED_KEY) === "1");
  const desktop = useDesktop();
  // Whether the phone section sheet and the command palette are open.
  const [mobileNav, setMobileNav] = useState(false);
  const [palette, setPalette] = useState(false);
  const togglePalette = useCallback(() => setPalette((open) => !open), []);
  useCommandPaletteShortcut(togglePalette);

  // The session gate. Every hook above runs on every render; only after them may we return early.
  if (session.isPending) return <ShellSkeleton />;
  if (session.isError)
    return <SessionError message={errorMessage(session.error)} onRetry={() => session.refetch()} />;
  // A fresh install has no staff accounts yet: send the visitor to first-time setup.
  if (session.data.setupRequired) return <Navigate to="/setup" replace />;
  // Not signed in: go to sign-in, which returns here afterwards.
  if (!user)
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;

  // `visibleSections` also drops sandbox-only sections when the API is not in sandbox mode, but
  // `allowed` checks only the role: such a page still opens by its address and explains itself.
  const visibleSections = sectionsFor(user.role, session.data.sandbox);
  const allowed = !section || section.roles.includes(user.role);
  const organization = workspace.data?.organizations.find((org) => org.id === user.orgId);
  // Below the desktop breakpoint the sidebar is always the icon rail; on desktop it can be folded.
  const narrowSidebar = !desktop || collapsed;

  const toggleCollapsed = () =>
    setCollapsed((current) => {
      writeStored(COLLAPSED_KEY, current ? null : "1");
      return !current;
    });

  const signOut = () =>
    logout.mutate(undefined, {
      onSuccess: () => navigate("/login", { replace: true }),
      onError: (error) => toast.error(errorMessage(error)),
    });

  const sidebarProps = { user, organization, sections: visibleSections, workspace: workspace.data };

  return (
    // One live ledger connection (server-sent events) shared by every screen in the console.
    <LedgerStreamProvider>
      <div className="flex min-h-dvh bg-bg" data-role={user.role}>
        <a
          href="#console-main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2"
        >
          Skip to content
        </a>
        <SidebarColumn narrow={narrowSidebar}>
          <Sidebar
            {...sidebarProps}
            collapsed={narrowSidebar}
            onToggleCollapsed={desktop ? toggleCollapsed : undefined}
          />
        </SidebarColumn>
        {/* On phones the full section list opens from the tab bar's "More" item as a sheet. */}
        <Sheet open={mobileNav} onOpenChange={setMobileNav}>
          <SheetContent title="All sections" side="bottom" className="p-0">
            <Sidebar {...sidebarProps} onNavigate={() => setMobileNav(false)} />
          </SheetContent>
        </Sheet>

        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar
            user={user}
            organization={organization}
            section={section}
            onOpenPalette={() => setPalette(true)}
            onSignOut={signOut}
          />
          <main
            id="console-main"
            className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-[calc(104px+env(safe-area-inset-bottom))] sm:px-6 sm:pt-8 md:pb-8 lg:px-8"
          >
            {workspace.isError && (
              <WorkspaceError
                message={errorMessage(workspace.error)}
                onRetry={() => workspace.refetch()}
              />
            )}
            {allowed ? (
              <Outlet />
            ) : (
              <SectionNotAllowed
                sectionLabel={section?.label}
                role={user.role}
                onGoToOverview={() => navigate("/console/overview")}
              />
            )}
          </main>
        </div>
        <ConsoleTabBar
          role={user.role}
          sections={visibleSections}
          workspace={workspace.data}
          onOpenMore={() => setMobileNav(true)}
        />
        <CommandPalette
          open={palette}
          onOpenChange={setPalette}
          sections={visibleSections}
          onSignOut={signOut}
        />
      </div>
    </LedgerStreamProvider>
  );
}
