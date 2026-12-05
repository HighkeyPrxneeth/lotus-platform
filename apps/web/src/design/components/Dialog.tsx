// Modal dialogs built on Radix UI: a centered panel over a dimmed page, which keeps keyboard focus
// inside until it is closed.
import * as RadixDialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../cn";

/** The dialog. Holds whether it is open; wrap the trigger and DialogContent in it. */
export const Dialog = RadixDialog.Root;
/** The element that opens the dialog. */
export const DialogTrigger = RadixDialog.Trigger;
/** Closes the dialog when pressed, for a Cancel button in the footer. */
export const DialogClose = RadixDialog.Close;

export interface DialogContentProps {
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** Action buttons, right-aligned in a footer bar. */
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const widths = { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-2xl" };

/**
 * The dialog panel: title, optional description, a close button, scrolling content and a footer.
 */
export function DialogContent({
  title,
  description,
  children,
  footer,
  size = "md",
  className,
}: DialogContentProps) {
  return (
    <RadixDialog.Portal>
      <RadixDialog.Overlay className="fixed inset-0 z-50 bg-overlay backdrop-blur-[2px] animate-fade-in" />
      <RadixDialog.Content
        className={cn(
          "fixed left-1/2 top-[12vh] z-50 flex max-h-[80vh] w-[calc(100vw-32px)] -translate-x-1/2 flex-col",
          "rounded-xl border border-border bg-surface shadow-popover animate-pop-in focus-visible:outline-none",
          widths[size],
          className,
        )}
        // Without a description, aria-describedby is set to undefined on purpose: that tells Radix
        // the dialog has none, instead of pointing screen readers at a missing element.
        {...(description ? {} : { "aria-describedby": undefined })}
      >
        <div className="flex items-start justify-between gap-4 px-5 pt-5 pb-1">
          <div className="min-w-0">
            <RadixDialog.Title className="text-lg font-semibold text-fg">{title}</RadixDialog.Title>
            {description && (
              <RadixDialog.Description className="mt-1 text-base text-fg-muted">
                {description}
              </RadixDialog.Description>
            )}
          </div>
          <RadixDialog.Close
            aria-label="Close"
            className="-mr-1.5 -mt-1 inline-flex size-8 shrink-0 items-center justify-center rounded-md text-fg-subtle hover:bg-surface-2 hover:text-fg"
          >
            <X className="size-4" aria-hidden />
          </RadixDialog.Close>
        </div>
        {children && <div className="min-h-0 overflow-y-auto px-5 py-4">{children}</div>}
        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 rounded-b-xl border-t border-border bg-surface-2/50 px-5 py-3">
            {footer}
          </div>
        )}
      </RadixDialog.Content>
    </RadixDialog.Portal>
  );
}
