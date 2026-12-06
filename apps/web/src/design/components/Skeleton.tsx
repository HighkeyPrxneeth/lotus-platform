// A gray shimmering block that stands in for content while it loads.
import type { HTMLAttributes } from "react";
import { cn } from "../cn";

/** Placeholder for content that is loading. Prefer this to spinners for anything with a shape. */
export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden
      className={cn(
        "rounded-md bg-[linear-gradient(90deg,var(--surface-2)_25%,var(--surface-3)_50%,var(--surface-2)_75%)] bg-[length:200%_100%] animate-shimmer",
        className,
      )}
      {...props}
    />
  );
}
