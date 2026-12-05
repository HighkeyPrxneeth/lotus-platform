// The console's section list. The same component draws the full sidebar, the narrow icon rail
// (where each item shows its name in a tooltip) and the phone "All sections" sheet.
import { PanelLeftClose, PanelLeftOpen, ScanLine, Smartphone } from "lucide-react";
import type { ReactNode } from "react";
import { Link, NavLink, useMatch } from "react-router";
import { IconButton, LogoMark, Tooltip, cn } from "@/design";
import type { Organization, User, Workspace } from "@/lib/api/types";
import { roleName } from "@/lib/roles";
import type { ConsoleSection, SectionGroup } from "./sections";

interface SidebarProps {
  user: User;
  organization: Organization | undefined;
  sections: ConsoleSection[];
  workspace: Workspace | undefined;
  /** Draw the narrow icon rail instead of the full list. */
  collapsed?: boolean;
  /** Shows the fold button when given (desktop only). */
  onToggleCollapsed?: () => void;
  /** Called when a link is followed, so the phone sheet can close itself. */
  onNavigate?: () => void;
}

/** Links out of the console, pinned to the bottom of the sidebar. */
const utilityLinks = [
  { to: "/verify", label: "Public verification", icon: <ScanLine /> },
  { to: "/patient", label: "Patient app", icon: <Smartphone /> },
];

/**
 * Splits the sections into their groups (Workspace, Operations and so on), keeping the order in
 * which each group first appears and the section order inside each group.
 */
function groupSections(sections: ConsoleSection[]): Map<SectionGroup, ConsoleSection[]> {
  const groups = new Map<SectionGroup, ConsoleSection[]>();
  for (const section of sections) {
    const members = groups.get(section.group) ?? [];
    groups.set(section.group, [...members, section]);
  }
  return groups;
}

function NavItem({
  section,
  count,
  collapsed,
  onNavigate,
}: {
  section: ConsoleSection;
  count: number;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  // Worked out here rather than in NavLink's className callback: the tooltip trigger merges
  // class names as strings, which drops a callback, so the rail would lose its active state.
  const isActive = Boolean(useMatch({ path: `/console/${section.id}`, end: false }));
  // The rail shows only an icon, so the link needs a spoken name (with the count, if any).
  // The full list shows the name and count as text, so it needs none.
  let railLabel: string | undefined;
  if (collapsed) railLabel = count > 0 ? `${section.label}, ${count} pending` : section.label;
  const link = (
    <NavLink
      to={`/console/${section.id}`}
      onClick={onNavigate}
      aria-label={railLabel}
      className={cn(
        "group flex h-9 items-center gap-2.5 rounded-md px-2.5 text-base text-fg-muted transition-colors duration-150",
        "hover:bg-surface-2 hover:text-fg [&_svg]:size-[18px] [&_svg]:shrink-0",
        isActive &&
          "bg-accent-soft font-semibold text-accent-text hover:bg-accent-soft hover:text-accent-text",
        collapsed && "justify-center px-0",
      )}
    >
      {section.icon}
      {!collapsed && <span className="flex-1 truncate">{section.label}</span>}
      {!collapsed && count > 0 && (
        <span className="min-w-5 rounded-full bg-accent-soft px-1.5 text-center text-xs font-medium text-accent-text tabular-nums">
          {count}
        </span>
      )}
    </NavLink>
  );
  if (!collapsed) return link;
  return (
    <Tooltip
      content={count > 0 ? `${section.label} · ${count} pending` : section.label}
      side="right"
    >
      {link}
    </Tooltip>
  );
}

/** The organization name and role badge at the top. The rail shows only the logo. */
function SidebarHeader({
  user,
  organization,
  collapsed,
}: {
  user: User;
  organization: Organization | undefined;
  collapsed: boolean;
}) {
  return (
    <div
      className={cn(
        "flex h-14 shrink-0 items-center gap-2.5 px-3",
        collapsed && "justify-center px-0",
      )}
    >
      <Link to="/console/overview" aria-label="Console home" className="rounded-[7px]">
        <LogoMark />
      </Link>
      {!collapsed && (
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-base font-semibold text-fg">
            {organization?.name ?? "Consortium"}
          </div>
          <span className="mt-0.5 inline-flex max-w-full items-center rounded-full bg-role px-2 py-px text-xs font-semibold text-on-role">
            <span className="truncate">{roleName(user.role)}</span>
          </span>
        </div>
      )}
    </div>
  );
}

/**
 * One of the links out of the console: an icon with a tooltip on the rail, a text row otherwise.
 */
function UtilityLink({
  to,
  label,
  icon,
  collapsed,
  onNavigate,
}: {
  to: string;
  label: string;
  icon: ReactNode;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  if (collapsed)
    return (
      <Tooltip content={label} side="right">
        <Link
          to={to}
          aria-label={label}
          className="flex size-8 items-center justify-center rounded-md text-fg-muted hover:bg-surface-2 hover:text-fg [&_svg]:size-4"
        >
          {icon}
        </Link>
      </Tooltip>
    );
  return (
    <Link
      to={to}
      onClick={onNavigate}
      className="flex h-8 items-center gap-2.5 rounded-md px-2 text-base text-fg-muted hover:bg-surface-2 hover:text-fg [&_svg]:size-4"
    >
      {icon}
      {label}
    </Link>
  );
}

/** Role-aware console navigation. Collapses to an icon rail on desktop; lives in a sheet on phones. */
export function Sidebar({
  user,
  organization,
  sections,
  workspace,
  collapsed = false,
  onToggleCollapsed,
  onNavigate,
}: SidebarProps) {
  const groups = groupSections(sections);

  return (
    <div className="flex h-full flex-col">
      <SidebarHeader user={user} organization={organization} collapsed={collapsed} />

      <nav aria-label="Console" className="flex-1 overflow-y-auto px-2 pt-2 pb-4">
        {[...groups].map(([group, items]) => (
          <div key={group} className="mb-4 last:mb-0">
            {/* The first group (Workspace) needs no heading. Later groups get a heading in the
                full list, or a thin divider on the rail. */}
            {!collapsed && group !== "Workspace" && (
              <div className="px-2 pb-1 text-xs font-medium text-fg-subtle">{group}</div>
            )}
            {collapsed && group !== "Workspace" && (
              <div className="mx-2 mb-2 h-px bg-border" aria-hidden />
            )}
            <div className="grid gap-0.5">
              {items.map((section) => (
                <NavItem
                  key={section.id}
                  section={section}
                  count={workspace && section.count ? section.count(workspace) : 0}
                  collapsed={collapsed}
                  onNavigate={onNavigate}
                />
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div
        className={cn(
          "grid gap-0.5 border-t border-border p-2",
          collapsed && "justify-items-center",
        )}
      >
        {utilityLinks.map((link) => (
          <UtilityLink
            key={link.to}
            to={link.to}
            label={link.label}
            icon={link.icon}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
        ))}
        {onToggleCollapsed && (
          <IconButton
            className={cn("mt-1", !collapsed && "justify-self-end")}
            size="sm"
            label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            icon={collapsed ? <PanelLeftOpen aria-hidden /> : <PanelLeftClose aria-hidden />}
            onClick={onToggleCollapsed}
          />
        )}
      </div>
    </div>
  );
}
