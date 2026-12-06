// The console's top bar: where you are (organization, group and section), the search button that
// opens the command palette, the ledger status, the theme switch and the account menu.
import { Search } from "lucide-react";
import { IconButton, Kbd, ThemeToggle } from "@/design";
import type { Organization, User } from "@/lib/api/types";
import { LedgerIndicator } from "./LedgerIndicator";
import type { ConsoleSection } from "./sections";
import { UserMenu } from "./UserMenu";

interface TopBarProps {
  user: User;
  organization: Organization | undefined;
  section: ConsoleSection | undefined;
  onOpenPalette: () => void;
  onSignOut: () => void;
}

// Apple keyboards show ⌘ for the palette shortcut; everyone else uses Ctrl.
const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export function TopBar({ user, organization, section, onOpenPalette, onSignOut }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-bg/85 px-4 backdrop-blur-xl lg:px-6">
      <nav aria-label="Breadcrumb" className="min-w-0 flex-1 leading-tight">
        {/* Below the desktop sidebar, the top bar is where the organization stays visible. */}
        <p className="truncate text-xs font-medium text-fg-subtle lg:hidden">
          {organization?.name ?? "Consortium"}
        </p>
        <ol className="flex items-center gap-1.5 text-lg lg:text-base">
          <li className="hidden text-fg-subtle lg:block">{section?.group ?? "Console"}</li>
          <li aria-hidden className="hidden text-fg-subtle lg:block">
            /
          </li>
          <li className="truncate font-semibold text-fg" aria-current="page">
            {section?.label ?? "Not found"}
          </li>
        </ol>
      </nav>
      <button
        type="button"
        onClick={onOpenPalette}
        className="hidden h-9 w-64 items-center gap-2 rounded-md border border-border bg-surface px-3 text-base text-fg-subtle transition-colors hover:border-border-strong md:flex"
      >
        <Search className="size-4" aria-hidden />
        <span className="flex-1 text-left">Search or jump to…</span>
        <span className="flex gap-0.5">
          <Kbd>{isMac ? "⌘" : "Ctrl"}</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>
      <IconButton
        className="md:hidden"
        label="Search"
        icon={<Search aria-hidden />}
        onClick={onOpenPalette}
      />
      <LedgerIndicator />
      <ThemeToggle className="hidden sm:inline-flex" />
      <UserMenu user={user} organization={organization} onSignOut={onSignOut} />
    </header>
  );
}
