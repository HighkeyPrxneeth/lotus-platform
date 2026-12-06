// Building blocks shared by the patient screens: a big thumb-sized button, the screen header,
// grouped rows like a phone's settings list, and the bottom sheet. All text is translated.
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { Button, cn, SheetContent, type ButtonProps } from "@/design";
import { useT } from "./vault-context";

/** Primary phone action: full width, 52px tall, an easy thumb target. */
export function BigButton({ className, ...props }: ButtonProps) {
  return <Button {...props} className={cn("h-[52px] w-full rounded-lg text-lg", className)} />;
}

interface ScreenHeaderProps {
  title: ReactNode;
  body?: ReactNode;
  /** Path of the parent screen, for sub-screens of Settings. */
  back?: string;
  action?: ReactNode;
}

export function ScreenHeader({ title, body, back, action }: ScreenHeaderProps) {
  const t = useT();
  return (
    <header className="pb-5">
      {back && (
        <Link
          to={back}
          className="-ml-1 mb-2 inline-flex h-8 items-center gap-0.5 rounded-md pr-2 text-base text-fg-muted hover:text-fg [&_svg]:size-5"
        >
          <ChevronLeft aria-hidden />
          {t("back")}
        </Link>
      )}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold tracking-[-0.025em] text-fg">{title}</h1>
          {body && <p className="mt-1 text-base text-fg-muted">{body}</p>}
        </div>
        {action}
      </div>
    </header>
  );
}

/** A titled, inset list of rows, like a grouped table on a phone. */
export function RowGroup({
  title,
  action,
  children,
  className,
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("mt-6 min-w-0 first:mt-0", className)}>
      {(title || action) && (
        <div className="mb-2 flex items-baseline justify-between gap-3 px-1">
          <h2 className="text-sm font-semibold uppercase tracking-[0.04em] text-fg-subtle">
            {title}
          </h2>
          {action}
        </div>
      )}
      <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface shadow-sm">
        {children}
      </div>
    </section>
  );
}

interface RowProps {
  icon?: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  trailing?: ReactNode;
  /** With a path the whole row is a link; otherwise it's static content. */
  to?: string;
  onClick?: () => void;
}

/**
 * One row of a RowGroup. (Not the same as the design gallery's ExampleRow, which only lays example
 * components out in a line.)
 */
export function Row({ icon, title, detail, trailing, to, onClick }: RowProps) {
  const rowContent = (
    <>
      {icon && (
        <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-surface-2 text-fg-muted [&_svg]:size-5">
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-medium leading-snug text-fg">{title}</span>
        {detail && <span className="mt-0.5 block text-sm text-fg-muted">{detail}</span>}
      </span>
      {trailing}
      {(to || onClick) && <ChevronRight className="size-4 shrink-0 text-fg-subtle" aria-hidden />}
    </>
  );
  const rowClasses = "flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left";
  const pressableClasses = "transition-colors hover:bg-surface-2/60 active:bg-surface-2";
  if (to)
    return (
      <Link to={to} className={cn(rowClasses, pressableClasses)}>
        {rowContent}
      </Link>
    );
  if (onClick)
    return (
      <button type="button" onClick={onClick} className={cn(rowClasses, pressableClasses)}>
        {rowContent}
      </button>
    );
  return <div className={rowClasses}>{rowContent}</div>;
}

/** Bottom sheet on a phone, a card floating over the frame on desktop. */
export function PhoneSheet({
  className,
  ...props
}: Omit<Parameters<typeof SheetContent>[0], "side">) {
  return (
    <SheetContent
      {...props}
      side="bottom"
      className={cn(
        "md:inset-x-auto md:bottom-10 md:left-1/2 md:w-[398px] md:-translate-x-1/2 md:rounded-[24px] md:border",
        className,
      )}
    />
  );
}
