import type { ReactNode } from "react";
import { LogoMark } from "@/design";
import { PublicLayout } from "@/app/public/PublicLayout";

export interface AuthLayoutProps {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}

/** Centered, single-column frame for sign-in, first-run setup and invitations. */
export function AuthLayout({ title, description, children, footer }: AuthLayoutProps) {
  return (
    <PublicLayout footer={false}>
      <div className="relative isolate overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-80 bg-[linear-gradient(var(--grid-line)_1px,transparent_1px),linear-gradient(90deg,var(--grid-line)_1px,transparent_1px)] bg-[size:32px_32px] [mask-image:radial-gradient(ellipse_60%_80%_at_50%_0%,black,transparent)]"
        />
        <div className="mx-auto flex w-full max-w-[400px] flex-col px-4 pt-14 pb-16 sm:pt-20">
          <LogoMark className="size-9 rounded-[9px]" />
          <h1 className="mt-6 text-2xl font-semibold tracking-tight text-fg">{title}</h1>
          {description && <p className="mt-2 text-base text-fg-muted">{description}</p>}
          <div className="mt-8">{children}</div>
          {footer && (
            <div className="mt-8 border-t border-border pt-5 text-sm text-fg-subtle">{footer}</div>
          )}
        </div>
      </div>
    </PublicLayout>
  );
}
