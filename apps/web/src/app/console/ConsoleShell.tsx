import { Lock, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { Button, Callout, EmptyState, Sheet, SheetContent, Skeleton, cn, toast } from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useLogout, useSession, useWorkspace } from "@/lib/api/queries";
import { LedgerStreamProvider } from "@/lib/ledger";
import { readStored, writeStored } from "@/lib/storage";
import { roleName } from "@/lib/roles";
import { CommandPalette, useCommandPaletteShortcut } from "./CommandPalette";
import { ConsoleTabBar } from "./ConsoleTabBar";
import { sectionsFor } from "./sections";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { useConsoleSection } from "./useConsoleSection";

const COLLAPSED_KEY = "lotus.sidebar-collapsed";

/** True from the desktop breakpoint up; tablets get the icon rail, phones the tab bar. */
function useDesktop() {
  const query = "(min-width: 1024px)";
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
  const [mobileNav, setMobileNav] = useState(false);
  const [palette, setPalette] = useState(false);
  const togglePalette = useCallback(() => setPalette((open) => !open), []);
  useCommandPaletteShortcut(togglePalette);

  if (session.isPending) return <ShellSkeleton />;
  if (session.isError)
    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg px-4">
        <Callout tone="danger" title="Can’t open the console" className="max-w-md">
          {errorMessage(session.error)}
          <Button className="mt-3" size="sm" variant="secondary" onClick={() => session.refetch()}>
            Try again
          </Button>
        </Callout>
      </div>
    );
  if (session.data.setupRequired) return <Navigate to="/setup" replace />;
  if (!user)
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;

  const visible = sectionsFor(user.role, session.data.sandbox);
  // A section that depends on the API profile stays out of the navigation but can explain itself.
  const allowed = !section || section.roles.includes(user.role);
  const organization = workspace.data?.organizations.find((o) => o.id === user.orgId);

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

  const sidebarProps = { user, organization, sections: visible, workspace: workspace.data };

  return (
    <LedgerStreamProvider>
      <div className="flex min-h-dvh bg-bg" data-role={user.role}>
        <a
          href="#console-main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2"
        >
          Skip to content
        </a>
        <aside
          className={cn(
            "hidden shrink-0 border-r border-border bg-surface transition-[width] duration-200 ease-out md:block",
            !desktop || collapsed ? "w-16" : "w-64",
          )}
        >
          <div className="sticky top-0 h-dvh">
            <Sidebar
              {...sidebarProps}
              collapsed={!desktop || collapsed}
              onToggleCollapsed={desktop ? toggleCollapsed : undefined}
            />
          </div>
        </aside>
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
              <Callout
                tone="danger"
                title="Couldn’t load your workspace"
                className="mb-6"
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    leadingIcon={<RotateCcw aria-hidden />}
                    onClick={() => workspace.refetch()}
                  >
                    Retry
                  </Button>
                }
              >
                {errorMessage(workspace.error)}
              </Callout>
            )}
            {allowed ? (
              <Outlet />
            ) : (
              <EmptyState
                bordered
                icon={<Lock aria-hidden />}
                title={`${section?.label} isn’t part of the ${roleName(user.role).toLowerCase()} workspace`}
                description="Your organization’s role decides which sections you can open."
                action={
                  <Button variant="secondary" onClick={() => navigate("/console/overview")}>
                    Go to overview
                  </Button>
                }
              />
            )}
          </main>
        </div>
        <ConsoleTabBar
          role={user.role}
          sections={visible}
          workspace={workspace.data}
          onOpenMore={() => setMobileNav(true)}
        />
        <CommandPalette
          open={palette}
          onOpenChange={setPalette}
          sections={visible}
          onSignOut={signOut}
        />
      </div>
    </LedgerStreamProvider>
  );
}
