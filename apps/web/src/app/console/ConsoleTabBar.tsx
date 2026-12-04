// The console's bottom tab bar on phones (hidden from tablet width up, where the sidebar takes
// over). It shows the four or so sections a role uses most, then a More button that opens the
// full section list.
import { Ellipsis } from "lucide-react";
import { NavLink } from "react-router";
import { cn, haptic } from "@/design";
import type { Role, Workspace } from "@/lib/api/types";
import type { ConsoleSection } from "./sections";

/** The section ids each role reaches most, in thumb order. Everything else is under More. */
const PHONE_TABS_BY_ROLE: Record<Role, string[]> = {
  manufacturer: ["overview", "lots", "shipments", "inventory"],
  distributor: ["incoming", "outgoing", "inventory", "returns"],
  pharmacy: ["counter", "incoming", "inventory", "transfers"],
  prescriber: ["prescribe", "permits", "overview"],
  regulator: ["overview", "recalls", "investigations", "regions"],
  operator: ["organizations", "staff", "integrations", "audit"],
  auditor: ["audit", "inventory", "integrations", "overview"],
};

/** Tab labels have room for about nine characters; longer section names get a short form. */
const SHORT_TAB_LABELS: Record<string, string> = {
  investigations: "Signals",
  regions: "Regions",
  organizations: "Orgs",
  integrations: "Health",
  inventory: "Stock",
  prescribe: "Issue",
  permits: "Permits",
  shipments: "Ship",
  transfers: "Transfers",
  imports: "Sources",
};

/** Classes for one tab: icon above a small label. The current tab carries `is-active`. */
const tabClasses =
  "group flex h-full flex-col items-center justify-start gap-1 text-xs font-semibold text-fg-subtle transition-colors [&_svg]:size-[22px]";
/** Classes for the rounded shape behind a tab's icon, tinted when its tab is active. */
const iconPillClasses =
  "relative flex h-8 w-14 items-center justify-center rounded-full transition-colors group-[.is-active]:bg-accent-soft group-[.is-active]:text-accent-text";

/**
 * The role's tab sections that this user can see, in the role's order. If none match (an
 * unexpected role), the first four visible sections are used instead.
 */
function phoneTabSections(role: Role, sections: ConsoleSection[]): ConsoleSection[] {
  const byId = new Map(sections.map((section) => [section.id, section]));
  const picked = (PHONE_TABS_BY_ROLE[role] ?? [])
    .map((id) => byId.get(id))
    .filter((section): section is ConsoleSection => Boolean(section));
  return picked.length > 0 ? picked : sections.slice(0, 4);
}

interface ConsoleTabBarProps {
  role: Role;
  sections: ConsoleSection[];
  workspace: Workspace | undefined;
  onOpenMore: () => void;
}

/** Bottom tab bar for the console on phones: the role's main sections and a More button. */
export function ConsoleTabBar({ role, sections, workspace, onOpenMore }: ConsoleTabBarProps) {
  const tabs = phoneTabSections(role, sections);
  return (
    <nav
      aria-label="Sections"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
    >
      <ul className="flex h-[72px] px-1.5 pt-1.5">
        {tabs.map((section) => (
          <SectionTab
            key={section.id}
            section={section}
            count={workspace && section.count ? section.count(workspace) : 0}
          />
        ))}
        <li className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => {
              haptic("tap");
              onOpenMore();
            }}
            className={cn(tabClasses, "w-full")}
          >
            <span className={iconPillClasses}>
              <Ellipsis aria-hidden />
            </span>
            More
          </button>
        </li>
      </ul>
    </nav>
  );
}

/** One section tab, with a red badge when the section has items waiting (for example shipments). */
function SectionTab({ section, count }: { section: ConsoleSection; count: number }) {
  return (
    <li className="min-w-0 flex-1">
      <NavLink
        to={`/console/${section.id}`}
        title={section.label}
        onClick={() => haptic("selection")}
        className={({ isActive }) => cn(tabClasses, isActive && "is-active text-fg")}
      >
        <span className={iconPillClasses}>
          {section.icon}
          {count > 0 && (
            <span className="absolute -top-1 left-8 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-surface bg-danger-solid px-1 text-[11px] font-semibold text-white tabular-nums">
              {count}
              <span className="sr-only"> pending</span>
            </span>
          )}
        </span>
        <span className="max-w-full truncate px-1">
          {SHORT_TAB_LABELS[section.id] ?? section.label}
        </span>
      </NavLink>
    </li>
  );
}
