// The ⌘K (Ctrl+K) command palette: a search box that jumps to any console section or runs a quick
// action. It is built on cmdk, a small library that filters and keyboard-navigates the list.
import { Command } from "cmdk";
import { LogOut, Monitor, Moon, Palette, ScanLine, Search, Smartphone, Sun } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { Kbd, useTheme, type ThemeChoice } from "@/design";
import type { ConsoleSection } from "./sections";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sections: ConsoleSection[];
  onSignOut: () => void;
}

/** Opens or closes the palette on ⌘K / Ctrl+K anywhere in the console. */
export function useCommandPaletteShortcut(toggle: () => void) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        // Stop the browser's own Ctrl+K action (focusing its search bar in some browsers).
        event.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggle]);
}

/**
 * One row of the palette. `value` is the hidden text the search box matches against, so it can
 * hold extra words people might type ("log out" for Sign out).
 */
function PaletteItem({
  icon,
  children,
  onSelect,
  value,
  hint,
}: {
  icon: ReactNode;
  children: ReactNode;
  onSelect: () => void;
  value: string;
  /** Small text at the right, such as the section's group. */
  hint?: ReactNode;
}) {
  return (
    <Command.Item
      value={value}
      onSelect={onSelect}
      className="flex h-9 cursor-default select-none items-center gap-2.5 rounded-md px-2.5 text-base text-fg outline-none data-[selected=true]:bg-surface-2 [&_svg]:size-4 [&_svg]:text-fg-subtle"
    >
      {icon}
      <span className="flex-1 truncate">{children}</span>
      {hint && <span className="text-xs text-fg-subtle">{hint}</span>}
    </Command.Item>
  );
}

// cmdk renders each group's heading with a `cmdk-group-heading` attribute; these classes style it.
const groupClasses =
  "px-1.5 py-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-fg-subtle";

/** The "Go to" group: every console section this user can see. */
function GoToGroup({
  sections,
  goTo,
}: {
  sections: ConsoleSection[];
  goTo: (path: string) => void;
}) {
  return (
    <Command.Group heading="Go to" className={groupClasses}>
      {sections.map((section) => (
        <PaletteItem
          key={section.id}
          value={`go ${section.label} ${section.title}`}
          icon={section.icon}
          onSelect={() => goTo(`/console/${section.id}`)}
          hint={section.group}
        >
          {section.label}
        </PaletteItem>
      ))}
    </Command.Group>
  );
}

/** Links to the public pages and the design system gallery. */
function PublicToolsGroup({ goTo }: { goTo: (path: string) => void }) {
  return (
    <Command.Group heading="Public tools" className={groupClasses}>
      <PaletteItem value="verify a pack" icon={<ScanLine />} onSelect={() => goTo("/verify")}>
        Verify a pack
      </PaletteItem>
      <PaletteItem value="patient app" icon={<Smartphone />} onSelect={() => goTo("/patient")}>
        Open the patient app
      </PaletteItem>
      <PaletteItem
        value="design system components"
        icon={<Palette />}
        onSelect={() => goTo("/design")}
      >
        Design system
      </PaletteItem>
    </Command.Group>
  );
}

/** Theme choices and sign-out. */
function PreferencesGroup({
  chooseTheme,
  signOut,
}: {
  chooseTheme: (choice: ThemeChoice) => void;
  signOut: () => void;
}) {
  return (
    <Command.Group heading="Preferences" className={groupClasses}>
      <PaletteItem value="theme light" icon={<Sun />} onSelect={() => chooseTheme("light")}>
        Use light theme
      </PaletteItem>
      <PaletteItem value="theme dark" icon={<Moon />} onSelect={() => chooseTheme("dark")}>
        Use dark theme
      </PaletteItem>
      <PaletteItem value="theme system" icon={<Monitor />} onSelect={() => chooseTheme("system")}>
        Match system theme
      </PaletteItem>
      <PaletteItem value="sign out log out" icon={<LogOut />} onSelect={signOut}>
        Sign out
      </PaletteItem>
    </Command.Group>
  );
}

/** ⌘K palette: jump to any section the role can see, switch theme, open public tools, sign out. */
export function CommandPalette({ open, onOpenChange, sections, onSignOut }: CommandPaletteProps) {
  const navigate = useNavigate();
  const { setChoice } = useTheme();
  // Every choice closes the palette first, then does its job.
  const run = (action: () => void) => {
    onOpenChange(false);
    action();
  };
  const goTo = (path: string) => run(() => navigate(path));

  return (
    <Command.Dialog
      open={open}
      onOpenChange={onOpenChange}
      label="Command palette"
      overlayClassName="fixed inset-0 z-50 bg-overlay animate-fade-in"
      contentClassName="fixed left-1/2 top-[14vh] z-50 w-[calc(100vw-32px)] max-w-xl -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-surface shadow-popover animate-pop-in"
    >
      <div className="flex items-center gap-2 border-b border-border px-3.5">
        <Search className="size-4 shrink-0 text-fg-subtle" aria-hidden />
        <Command.Input
          placeholder="Search sections and actions…"
          className="h-12 flex-1 bg-transparent text-lg text-fg outline-none placeholder:text-fg-subtle sm:text-base"
        />
        <Kbd>Esc</Kbd>
      </div>
      <Command.List className="max-h-[min(420px,60vh)] overflow-y-auto overscroll-contain py-1">
        <Command.Empty className="px-4 py-10 text-center text-base text-fg-muted">
          No matching sections or actions.
        </Command.Empty>
        <GoToGroup sections={sections} goTo={goTo} />
        <PublicToolsGroup goTo={goTo} />
        <PreferencesGroup
          chooseTheme={(choice) => run(() => setChoice(choice))}
          signOut={() => run(onSignOut)}
        />
      </Command.List>
    </Command.Dialog>
  );
}
