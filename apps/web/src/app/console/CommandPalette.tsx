import { Command } from "cmdk";
import { LogOut, Monitor, Moon, Palette, ScanLine, Search, Smartphone, Sun } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { Kbd, useTheme } from "@/design";
import type { ConsoleSection } from "./sections";

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sections: ConsoleSection[];
  onSignOut: () => void;
}

/** Opens the palette on ⌘K / Ctrl+K anywhere in the console. */
export function useCommandPaletteShortcut(toggle: () => void) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggle]);
}

function Item({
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

const groupClasses =
  "px-1.5 py-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-fg-subtle";

/** ⌘K palette: jump to any section the role can see, switch theme, open public tools, sign out. */
export function CommandPalette({ open, onOpenChange, sections, onSignOut }: CommandPaletteProps) {
  const navigate = useNavigate();
  const { setChoice } = useTheme();
  const run = (action: () => void) => {
    onOpenChange(false);
    action();
  };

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
        <Command.Group heading="Go to" className={groupClasses}>
          {sections.map((section) => (
            <Item
              key={section.id}
              value={`go ${section.label} ${section.title}`}
              icon={section.icon}
              onSelect={() => run(() => navigate(`/console/${section.id}`))}
              hint={section.group}
            >
              {section.label}
            </Item>
          ))}
        </Command.Group>
        <Command.Group heading="Public tools" className={groupClasses}>
          <Item
            value="verify a pack"
            icon={<ScanLine />}
            onSelect={() => run(() => navigate("/verify"))}
          >
            Verify a pack
          </Item>
          <Item
            value="patient app"
            icon={<Smartphone />}
            onSelect={() => run(() => navigate("/patient"))}
          >
            Open the patient app
          </Item>
          <Item
            value="design system components"
            icon={<Palette />}
            onSelect={() => run(() => navigate("/design"))}
          >
            Design system
          </Item>
        </Command.Group>
        <Command.Group heading="Preferences" className={groupClasses}>
          <Item value="theme light" icon={<Sun />} onSelect={() => run(() => setChoice("light"))}>
            Use light theme
          </Item>
          <Item value="theme dark" icon={<Moon />} onSelect={() => run(() => setChoice("dark"))}>
            Use dark theme
          </Item>
          <Item
            value="theme system"
            icon={<Monitor />}
            onSelect={() => run(() => setChoice("system"))}
          >
            Match system theme
          </Item>
          <Item value="sign out log out" icon={<LogOut />} onSelect={() => run(onSignOut)}>
            Sign out
          </Item>
        </Command.Group>
      </Command.List>
    </Command.Dialog>
  );
}
