import { Menu, Search } from "lucide-react";
import { IconButton, Kbd, ThemeToggle } from "@/design";
import type { Organization, User } from "@/lib/api/types";
import { LedgerIndicator } from "./LedgerIndicator";
import type { ConsoleSection } from "./sections";
import { UserMenu } from "./UserMenu";

export interface TopBarProps {
  user: User;
  organization: Organization | undefined;
  section: ConsoleSection | undefined;
  onOpenNavigation: () => void;
  onOpenPalette: () => void;
  onSignOut: () => void;
}

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export function TopBar({
  user,
  organization,
  section,
  onOpenNavigation,
  onOpenPalette,
  onSignOut,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center gap-2 border-b border-border bg-bg/85 px-3 backdrop-blur-md sm:px-4 lg:px-6">
      <IconButton
        className="lg:hidden"
        label="Open navigation"
        icon={<Menu aria-hidden />}
        onClick={onOpenNavigation}
      />
      <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
        <ol className="flex items-center gap-1.5 text-base">
          <li className="hidden text-fg-subtle sm:block">{section?.group ?? "Console"}</li>
          <li aria-hidden className="hidden text-fg-subtle sm:block">
            /
          </li>
          <li className="truncate font-medium text-fg" aria-current="page">
            {section?.label ?? "Not found"}
          </li>
        </ol>
      </nav>
      <button
        type="button"
        onClick={onOpenPalette}
        className="hidden h-8 w-64 items-center gap-2 rounded-md border border-border bg-surface px-2.5 text-base text-fg-subtle shadow-xs transition-colors hover:border-border-strong md:flex"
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
