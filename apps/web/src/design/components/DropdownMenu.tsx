// Drop-down menus built on Radix UI, such as the account menu in the console's top bar.
import * as RadixMenu from "@radix-ui/react-dropdown-menu";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../cn";

/** The menu. Holds whether it is open; wrap the trigger and content in it. */
export const DropdownMenu = RadixMenu.Root;
/** The element that opens the menu (usually with asChild around a button). */
export const DropdownMenuTrigger = RadixMenu.Trigger;

/** The floating panel of menu items. Lines up with the trigger's right edge by default. */
export function DropdownMenuContent({
  className,
  sideOffset = 6,
  align = "end",
  ...props
}: ComponentProps<typeof RadixMenu.Content>) {
  return (
    <RadixMenu.Portal>
      <RadixMenu.Content
        sideOffset={sideOffset}
        align={align}
        collisionPadding={8}
        className={cn(
          "z-50 min-w-52 rounded-lg border border-border bg-surface p-1 shadow-popover animate-pop-in",
          className,
        )}
        {...props}
      />
    </RadixMenu.Portal>
  );
}

export interface DropdownMenuItemProps extends ComponentProps<typeof RadixMenu.Item> {
  icon?: ReactNode;
  /** Keyboard shortcut text shown at the right. */
  shortcut?: ReactNode;
  /** Red text, for actions such as Sign out or Delete. */
  danger?: boolean;
}

/** One choice in the menu. */
export function DropdownMenuItem({
  icon,
  shortcut,
  danger,
  className,
  children,
  ...props
}: DropdownMenuItemProps) {
  return (
    <RadixMenu.Item
      className={cn(
        "flex h-8 cursor-default select-none items-center gap-2 rounded-md px-2 text-base outline-none",
        "data-[highlighted]:bg-surface-2 data-[disabled]:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
        danger ? "text-danger-text" : "text-fg",
        className,
      )}
      {...props}
    >
      {icon && <span className={danger ? "" : "text-fg-subtle"}>{icon}</span>}
      <span className="flex-1 truncate">{children}</span>
      {shortcut && <span className="text-xs text-fg-subtle">{shortcut}</span>}
    </RadixMenu.Item>
  );
}

/** Small gray heading for a group of items (it cannot be chosen). */
export function DropdownMenuLabel({ className, ...props }: ComponentProps<typeof RadixMenu.Label>) {
  return (
    <RadixMenu.Label
      className={cn("px-2 pt-1.5 pb-1 text-xs font-medium text-fg-subtle", className)}
      {...props}
    />
  );
}

/** A thin line between groups of items. */
export function DropdownMenuSeparator({
  className,
  ...props
}: ComponentProps<typeof RadixMenu.Separator>) {
  return <RadixMenu.Separator className={cn("-mx-1 my-1 h-px bg-border", className)} {...props} />;
}
