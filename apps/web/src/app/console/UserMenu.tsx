import { Building2, LogOut, Monitor, Moon, Sun } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  useTheme,
} from "@/design";
import type { Organization, User } from "@/lib/api/types";
import { roleName } from "@/lib/roles";

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return (
    (parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : (parts[0]?.[1] ?? ""))
  ).toUpperCase();
}

export function UserMenu({
  user,
  organization,
  onSignOut,
}: {
  user: User;
  organization: Organization | undefined;
  onSignOut: () => void;
}) {
  const { choice, setChoice } = useTheme();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Account: ${user.name}`}
        className="flex size-8 items-center justify-center rounded-full border border-border bg-surface-2 text-xs font-semibold text-fg-muted transition-colors hover:border-border-strong hover:text-fg"
      >
        {initials(user.name)}
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-64">
        <div className="px-2 pt-1.5 pb-2">
          <div className="truncate text-base font-medium text-fg">{user.name}</div>
          <div className="truncate text-sm text-fg-subtle">{user.email}</div>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Organization</DropdownMenuLabel>
        <div className="flex items-center gap-2 px-2 pb-2 text-base text-fg">
          <Building2 className="size-4 text-fg-subtle" aria-hidden />
          <div className="min-w-0">
            <div className="truncate">{organization?.name ?? "Consortium operations"}</div>
            <div className="truncate text-sm text-fg-subtle">
              {roleName(user.role)}
              {organization?.facility ? ` · ${organization.facility}` : ""}
            </div>
          </div>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Theme</DropdownMenuLabel>
        {(
          [
            ["light", "Light", <Sun key="light" />],
            ["dark", "Dark", <Moon key="dark" />],
            ["system", "System", <Monitor key="system" />],
          ] as const
        ).map(([value, label, icon]) => (
          <DropdownMenuItem
            key={value}
            icon={icon}
            onSelect={() => setChoice(value)}
            shortcut={choice === value ? "✓" : undefined}
          >
            {label}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem icon={<LogOut />} onSelect={onSignOut}>
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
