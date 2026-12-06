// Hover and focus tooltips, built on Radix UI (a library of accessible, unstyled components).
import * as RadixTooltip from "@radix-ui/react-tooltip";
import type { ReactNode } from "react";
import { cn } from "../cn";

/** Shares tooltip timing across the app; mounted once in app/providers.tsx. */
export const TooltipProvider = RadixTooltip.Provider;

export interface TooltipProps {
  content: ReactNode;
  children: ReactNode;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  /** Keeps the tooltip open, for example while showing "Copied". */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
}

/** Short supplementary text on hover and keyboard focus. Never the only place information lives. */
export function Tooltip({
  content,
  children,
  side = "top",
  align = "center",
  open,
  onOpenChange,
  className,
}: TooltipProps) {
  return (
    <RadixTooltip.Root delayDuration={250} open={open} onOpenChange={onOpenChange}>
      <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
      <RadixTooltip.Portal>
        <RadixTooltip.Content
          side={side}
          align={align}
          sideOffset={6}
          collisionPadding={8}
          className={cn(
            "z-50 max-w-72 rounded-md border border-border bg-surface px-2 py-1 text-xs text-fg shadow-popover",
            "animate-pop-in break-words",
            className,
          )}
        >
          {content}
        </RadixTooltip.Content>
      </RadixTooltip.Portal>
    </RadixTooltip.Root>
  );
}
