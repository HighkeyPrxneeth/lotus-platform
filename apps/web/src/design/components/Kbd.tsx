// A small key cap for showing keyboard keys, such as the Esc hint in the command palette.
import type { HTMLAttributes } from "react";
import { cn } from "../cn";

/** A keyboard key, for shortcuts such as ⌘K. */
export function Kbd({ className, ...props }: HTMLAttributes<HTMLElement>) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-[4px] border border-border bg-surface-2 px-1",
        "font-sans text-[11px] font-medium text-fg-muted shadow-[inset_0_-1px_0_var(--border)]",
        className,
      )}
      {...props}
    />
  );
}
