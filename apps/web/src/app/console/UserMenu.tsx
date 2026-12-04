// The round account button at the right of the console's top bar. Its menu shows who is signed in
// and for which organization, lets them pick the theme, and signs them out.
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

/**
 * Two letters for the avatar: the first letters of the first and last words ("Asha Devi Rao" gives
 * "AR"), or the first two letters of a one-word name ("Asha" gives "AS").
 */
function initials(name: string) {
  const words = name.trim().split(/\s+/);
  const firstWord = words[0] ?? "";
  if (words.length > 1) {
    const lastWord = words[words.length - 1] ?? "";
    return (firstWord.slice(0, 1) + lastWord.slice(0, 1)).toUpperCase();
  }
  return firstWord.slice(0, 2).toUpperCase();
}

/** The theme choices in the menu, in display order. */
const themeOptions = [
  { value: "light", label: "Light", icon: <Sun /> },
  { value: "dark", label: "Dark", icon: <Moon /> },
  { value: "system", label: "System", icon: <Monitor /> },
] as const;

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
        {themeOptions.map((option) => (
          <DropdownMenuItem
            key={option.value}
            icon={option.icon}
            onSelect={() => setChoice(option.value)}
            shortcut={choice === option.value ? "✓" : undefined}
          >
            {option.label}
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
