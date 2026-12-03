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
        {tabs && (
          <nav
            aria-label={tabsLabel}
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
                    <span className="relative flex h-8 w-14 items-center justify-center rounded-full transition-colors group-[.is-active]:bg-accent-soft group-[.is-active]:text-accent-text">
                      {tab.icon}
                      {tab.badge ? (
                        <span className="absolute -top-1 left-8 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-surface bg-danger-solid px-1 text-[11px] font-semibold text-white tabular-nums">
                          {tab.badge}
                          {tab.badgeLabel && <span className="sr-only"> {tab.badgeLabel}</span>}
                        </span>
                      ) : null}
                    </span>
                    <span className="max-w-full truncate px-1">{tab.label}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
    </div>
  );
}
