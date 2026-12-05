// The phone-shaped frame (header, scrolling screen, bottom tab bar) that the patient and guardian
// apps draw their screens inside.
import { useEffect, useRef, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router";
import { cn, haptic } from "@/design";

export interface FrameTab {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
  /** Small count shown on the tab, included in its accessible name. */
  badge?: number;
  /** Words a screen reader says after the count (for example "new alerts"); hidden on screen. */
  badgeLabel?: string;
}

interface PhoneFrameProps {
  header: ReactNode;
  tabs?: FrameTab[];
  tabsLabel: string;
  children: ReactNode;
}

/**
 * The phone-width stage shared by the patient and guardian apps. On a phone it is the screen, with
 * tabs fixed above the home indicator. From `md` up it becomes a soft-edged column centered on the
 * page, with its own scroll area, so the layout stays the one the screens were designed for.
 */
export function PhoneFrame({ header, tabs, tabsLabel, children }: PhoneFrameProps) {
  const scroller = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  // From `md` up the screen scrolls inside the frame, not the page, so the router's own scroll
  // reset does not reach it: start each new screen at the top here. (`scrollTo?.` because the
  // test browser, jsdom, does not implement it.)
  useEffect(() => {
    scroller.current?.scrollTo?.({ top: 0 });
  }, [pathname]);

  return (
    <div className="min-h-dvh bg-bg md:flex md:items-center md:justify-center md:bg-surface-2 md:p-6">
      <div className="relative flex min-h-dvh flex-col bg-bg md:h-[min(880px,calc(100dvh-48px))] md:min-h-0 md:w-[430px] md:overflow-hidden md:rounded-[36px] md:border md:border-border md:shadow-popover">
        <header className="sticky top-0 z-30 bg-bg/85 pt-[env(safe-area-inset-top)] backdrop-blur-xl md:static md:bg-bg">
          <div className="flex h-16 items-center gap-2 px-5">{header}</div>
        </header>
        <main
          id="main"
          ref={scroller}
          className={cn(
            "flex-1 px-5 pt-5 md:min-h-0 md:overflow-y-auto",
            tabs
              ? "pb-[calc(104px+env(safe-area-inset-bottom))]"
              : "pb-[calc(32px+env(safe-area-inset-bottom))]",
          )}
        >
          {children}
        </main>
        {tabs && <TabBar tabs={tabs} label={tabsLabel} />}
      </div>
    </div>
  );
}

/** The bottom tab bar. Each tab is a link; the current one gets a soft pill behind its icon. */
function TabBar({ tabs, label }: { tabs: FrameTab[]; label: string }) {
  return (
    <nav
      aria-label={label}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:absolute"
    >
      <ul className="flex h-[72px] px-1.5 pt-1.5">
        {tabs.map((tab) => (
          <li key={tab.to} className="min-w-0 flex-1">
            <NavLink
              to={tab.to}
              end={tab.end}
              onClick={() => haptic("selection")}
              className={({ isActive }) =>
                cn(
                  "group flex h-full flex-col items-center justify-start gap-1 text-xs font-semibold text-fg-subtle transition-colors [&_svg]:size-[22px]",
                  isActive && "is-active text-fg",
                )
              }
            >
              {/* `is-active` on the link lets this inner span style itself with
                  group-[.is-active]. */}
              <span className="relative flex h-8 w-14 items-center justify-center rounded-full transition-colors group-[.is-active]:bg-accent-soft group-[.is-active]:text-accent-text">
                {tab.icon}
                {tab.badge ? <TabBadge count={tab.badge} label={tab.badgeLabel} /> : null}
              </span>
              <span className="max-w-full truncate px-1">{tab.label}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The red count bubble on a tab's icon. Hidden by the caller when the count is 0. */
function TabBadge({ count, label }: { count: number; label?: string }) {
  return (
    <span className="absolute -top-1 left-8 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-surface bg-danger-solid px-1 text-[11px] font-semibold text-white tabular-nums">
      {count}
      {label && <span className="sr-only"> {label}</span>}
    </span>
  );
}
