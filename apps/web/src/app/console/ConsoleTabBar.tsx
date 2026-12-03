import { Ellipsis } from "lucide-react";
import { NavLink } from "react-router";
import { cn, haptic } from "@/design";
import type { Role, Workspace } from "@/lib/api/types";
import type { ConsoleSection } from "./sections";

/** The sections each role reaches most, in thumb order. Everything else is under More. */
const PRIMARY: Record<Role, string[]> = {
  manufacturer: ["overview", "lots", "shipments", "inventory"],
  distributor: ["incoming", "outgoing", "inventory", "returns"],
  pharmacy: ["counter", "incoming", "inventory", "transfers"],
  prescriber: ["prescribe", "permits", "overview"],
  regulator: ["overview", "recalls", "investigations", "regions"],
  operator: ["organizations", "staff", "integrations", "audit"],
  auditor: ["audit", "inventory", "integrations", "overview"],
};

/** Tab labels have room for about nine characters; longer section names get a short form. */
const SHORT: Record<string, string> = {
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

export function primarySections(role: Role, sections: ConsoleSection[]): ConsoleSection[] {
  const byId = new Map(sections.map((section) => [section.id, section]));
  const picked = (PRIMARY[role] ?? [])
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
  const tabs = primarySections(role, sections);
  const item =
    "group flex h-full flex-col items-center justify-start gap-1 text-xs font-semibold text-fg-subtle transition-colors [&_svg]:size-[22px]";
  const pill =
    "relative flex h-8 w-14 items-center justify-center rounded-full transition-colors group-[.is-active]:bg-accent-soft group-[.is-active]:text-accent-text";
  return (
    <nav
      aria-label="Sections"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
    >
      <ul className="flex h-[72px] px-1.5 pt-1.5">
        {tabs.map((section) => {
          const count = workspace && section.count ? section.count(workspace) : 0;
          return (
            <li key={section.id} className="min-w-0 flex-1">
              <NavLink
                to={`/console/${section.id}`}
                title={section.label}
                onClick={() => haptic("selection")}
                className={({ isActive }) => cn(item, isActive && "is-active text-fg")}
              >
                <span className={pill}>
                  {section.icon}
                  {count > 0 && (
                    <span className="absolute -top-1 left-8 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-surface bg-danger-solid px-1 text-[11px] font-semibold text-white tabular-nums">
                      {count}
                      <span className="sr-only"> pending</span>
                    </span>
                  )}
                </span>
                <span className="max-w-full truncate px-1">
                  {SHORT[section.id] ?? section.label}
                </span>
              </NavLink>
            </li>
          );
        })}
        <li className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => {
              haptic("tap");
              onOpenMore();
            }}
            className={cn(item, "w-full")}
          >
            <span className={pill}>
              <Ellipsis aria-hidden />
            </span>
            More
          </button>
        </li>
      </ul>
    </nav>
  );
}
