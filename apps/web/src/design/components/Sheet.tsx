import * as RadixDialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../cn";

export const Sheet = RadixDialog.Root;
export const SheetTrigger = RadixDialog.Trigger;
export const SheetClose = RadixDialog.Close;

export interface SheetContentProps {
  title: ReactNode;
  description?: ReactNode;
  /** Extra controls in the header, left of the close button. */
  actions?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  side?: "right" | "left" | "bottom";
  className?: string;
}

const sides = {
  right:
    "inset-y-0 right-0 h-dvh w-full max-w-md border-l animate-sheet-in-right sm:inset-y-2 sm:right-2 sm:h-[calc(100dvh-16px)] sm:rounded-xl sm:border",
  left: "inset-y-0 left-0 h-dvh w-[min(320px,88vw)] border-r animate-sheet-in-right",
  bottom:
    "inset-x-0 bottom-0 max-h-[88dvh] w-full rounded-t-[24px] border-t pb-[env(safe-area-inset-bottom)] animate-sheet-in-bottom",
};

/** A panel that slides over the page: activity streams, record details, mobile navigation. */
export function SheetContent({
  title,
  description,
  actions,
  children,
  footer,
  side = "right",
  className,
}: SheetContentProps) {
  return (
    <RadixDialog.Portal>
      <RadixDialog.Overlay className="fixed inset-0 z-50 bg-overlay animate-fade-in" />
      <RadixDialog.Content
        className={cn(
          "fixed z-50 flex flex-col border-border bg-surface shadow-popover focus-visible:outline-none",
          sides[side],
          className,
        )}
        {...(description ? {} : { "aria-describedby": undefined })}
      >
        {side === "bottom" && (
          <span
            aria-hidden
            className="mx-auto mt-2 block h-1.5 w-10 shrink-0 rounded-full bg-border-strong"
          />
        )}
        <div className="flex items-start gap-3 border-b border-border px-4 py-3">
          <div className="min-w-0 flex-1">
            <RadixDialog.Title className="text-lg font-semibold text-fg">{title}</RadixDialog.Title>
            {description && (
              <RadixDialog.Description className="mt-0.5 text-sm text-fg-muted">
                {description}
              </RadixDialog.Description>
            )}
          </div>
          {actions}
          <RadixDialog.Close
            aria-label="Close"
            className="-mr-1 inline-flex size-9 shrink-0 items-center justify-center rounded-md text-fg-subtle hover:bg-surface-2 hover:text-fg"
          >
            <X className="size-4" aria-hidden />
          </RadixDialog.Close>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer && <div className="border-t border-border px-4 py-3">{footer}</div>}
      </RadixDialog.Content>
    </RadixDialog.Portal>
  );
}
