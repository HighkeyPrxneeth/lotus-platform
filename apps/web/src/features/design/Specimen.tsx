// The building blocks of the design gallery page: a specimen card per component, a row to lay
// examples out in, and the heading of each gallery section.
import type { ReactNode } from "react";
import { cn } from "@/design";

/** One component's entry in the gallery: name, file, usage note and live examples. */
export function Specimen({
  name,
  file,
  note,
  children,
  className,
}: {
  name: string;
  file: string;
  note?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      // A link-friendly id: "Skeleton · Spinner · LiveDot" becomes
      // "component-skeleton-spinner-livedot".
      id={`component-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
      className="scroll-mt-20"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-lg font-semibold text-fg">{name}</h3>
        <code className="font-mono text-xs text-fg-subtle">src/design/components/{file}</code>
      </div>
      {note && <p className="mt-1 max-w-2xl text-base text-fg-muted">{note}</p>}
      <div
        className={cn("mt-3 rounded-lg border border-border bg-surface p-5 shadow-xs", className)}
      >
        {children}
      </div>
    </section>
  );
}

/** Lays example components out side by side, wrapping onto new lines as needed. */
export function ExampleRow({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex flex-wrap items-center gap-3", className)}>{children}</div>;
}

/** The heading of one gallery section; `id` is the target of the page's section links. */
export function GroupTitle({ children, id }: { children: ReactNode; id: string }) {
  return (
    <h2
      id={id}
      className="scroll-mt-20 border-b border-border pb-2 text-sm font-medium tracking-wide text-fg-subtle uppercase"
    >
      {children}
    </h2>
  );
}
