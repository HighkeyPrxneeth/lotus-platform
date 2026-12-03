import { PanelLeftClose, PanelLeftOpen, ScanLine, Smartphone } from "lucide-react";
import { Link, NavLink, useMatch } from "react-router";
import { IconButton, LogoMark, Tooltip, cn } from "@/design";
import type { Organization, User, Workspace } from "@/lib/api/types";
import { roleName } from "@/lib/roles";
import type { ConsoleSection, SectionGroup } from "./sections";

export interface SidebarProps {
  user: User;
  organization: Organization | undefined;
  sections: ConsoleSection[];
  workspace: Workspace | undefined;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  onNavigate?: () => void;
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
  const link = (
    <NavLink
      to={`/console/${section.id}`}
      onClick={onNavigate}
      aria-label={
        collapsed ? (count > 0 ? `${section.label}, ${count} pending` : section.label) : undefined
      }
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
  return collapsed ? (
    <Tooltip
      content={count > 0 ? `${section.label} · ${count} pending` : section.label}
      side="right"
    >
      {link}
    </Tooltip>
  ) : (
    link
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
  const groups = sections.reduce<Map<SectionGroup, ConsoleSection[]>>((map, section) => {
    map.set(section.group, [...(map.get(section.group) ?? []), section]);
    return map;
  }, new Map());

  return (
    <div className="flex h-full flex-col">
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

      <nav aria-label="Console" className="flex-1 overflow-y-auto px-2 pt-2 pb-4">
        {[...groups].map(([group, items]) => (
          <div key={group} className="mb-4 last:mb-0">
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
        {[
          { to: "/verify", label: "Public verification", icon: <ScanLine /> },
          { to: "/patient", label: "Patient app", icon: <Smartphone /> },
        ].map((link) =>
          collapsed ? (
            <Tooltip key={link.to} content={link.label} side="right">
              <Link
                to={link.to}
                aria-label={link.label}
                className="flex size-8 items-center justify-center rounded-md text-fg-muted hover:bg-surface-2 hover:text-fg [&_svg]:size-4"
              >
                {link.icon}
              </Link>
            </Tooltip>
          ) : (
            <Link
              key={link.to}
              to={link.to}
              onClick={onNavigate}
              className="flex h-8 items-center gap-2.5 rounded-md px-2 text-base text-fg-muted hover:bg-surface-2 hover:text-fg [&_svg]:size-4"
            >
              {link.icon}
              {link.label}
            </Link>
          ),
        )}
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
