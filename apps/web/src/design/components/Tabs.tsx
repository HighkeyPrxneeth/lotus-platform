import * as RadixTabs from "@radix-ui/react-tabs";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../cn";

export const Tabs = RadixTabs.Root;

export function TabsList({ className, ...props }: ComponentProps<typeof RadixTabs.List>) {
  return (
    <RadixTabs.List
      className={cn(
        "inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-md bg-surface-2 p-1 [scrollbar-width:none]",
        className,
      )}
      {...props}
    />
  );
}

export interface TabsTriggerProps extends ComponentProps<typeof RadixTabs.Trigger> {
  count?: ReactNode;
}

export function TabsTrigger({ className, count, children, ...props }: TabsTriggerProps) {
  return (
    <RadixTabs.Trigger
      className={cn(
        "relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[8px] px-3 text-base font-medium text-fg-muted",
        "transition-[color,background-color,box-shadow] duration-150 ease-out hover:text-fg",
        "data-[state=active]:bg-surface data-[state=active]:text-fg data-[state=active]:shadow-sm",
        "focus-visible:outline-offset-0 disabled:opacity-50",
        className,
      )}
      {...props}
    >
      {children}
      {count !== undefined && (
        <span className="rounded-full bg-surface-3 px-1.5 text-xs tabular-nums text-fg-muted">
          {count}
        </span>
      )}
    </RadixTabs.Trigger>
  );
}

export function TabsContent({ className, ...props }: ComponentProps<typeof RadixTabs.Content>) {
  return (
    <RadixTabs.Content className={cn("pt-4 focus-visible:outline-none", className)} {...props} />
  );
}
