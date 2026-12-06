// The shared frame of the staff sign-in, setup and invitation pages: the form on the left and,
// on wide screens, a brand panel with three short promises on the right.
import { FileCheck2, ShieldCheck, UserRoundX } from "lucide-react";
import type { ReactNode } from "react";
import { LogoMark } from "@/design";
import { PublicLayout } from "@/app/public/PublicLayout";

interface AuthLayoutProps {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}

const PROMISES = [
  { icon: FileCheck2, text: "Every handover is signed by both organizations." },
  { icon: UserRoundX, text: "Patients appear only as commitments, never by name." },
  { icon: ShieldCheck, text: "Recall responses are proven, and counted once." },
];

/** Staff-only brand panel beside the form; wide screens only, so phones keep a single column. */
function BrandPanel() {
  return (
    <aside className="relative isolate hidden overflow-hidden rounded-2xl bg-[linear-gradient(150deg,#0f766e,#0a4d47_70%,#083b37)] p-10 text-white lg:flex lg:flex-col">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 -right-24 -z-10 size-80 rounded-full bg-[radial-gradient(circle,rgb(127_211_199/0.35),transparent_70%)]"
      />
      <LogoMark className="size-14 shadow-sm ring-1 ring-white/20" />
      <p className="mt-10 text-3xl font-semibold tracking-tight text-balance">
        One shared ledger. No patient registry.
      </p>
      <p className="mt-3 max-w-sm text-lg text-white/75">
        Trace each lot from manufacturer to pharmacy, and reach the people who took it without
        knowing who they are.
      </p>
      <ul className="mt-auto grid gap-4 pt-10">
        {PROMISES.map(({ icon: Icon, text }) => (
          <li key={text} className="flex items-start gap-3 text-base text-white/85">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/10 ring-1 ring-white/15">
              <Icon className="size-4" aria-hidden />
            </span>
            <span className="pt-1.5">{text}</span>
          </li>
        ))}
      </ul>
    </aside>
  );
}

/** Sign-in, first-run setup and invitations: the form, with a brand panel on wide screens. */
export function AuthLayout({ title, description, children, footer }: AuthLayoutProps) {
  return (
    <PublicLayout footer={false}>
      <div className="relative isolate overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-80 bg-[linear-gradient(var(--grid-line)_1px,transparent_1px),linear-gradient(90deg,var(--grid-line)_1px,transparent_1px)] bg-[size:32px_32px] [mask-image:radial-gradient(ellipse_60%_80%_at_50%_0%,black,transparent)]"
        />
        <div className="mx-auto grid w-full max-w-[400px] gap-16 px-4 pt-14 pb-16 sm:pt-20 lg:max-w-5xl lg:grid-cols-[400px_1fr] lg:items-stretch lg:px-6">
          <div className="flex flex-col">
            <LogoMark className="size-10 lg:hidden" />
            <h1 className="mt-6 text-2xl font-semibold tracking-tight text-fg lg:mt-2">{title}</h1>
            {description && <p className="mt-2 text-base text-fg-muted">{description}</p>}
            <div className="mt-8">{children}</div>
            {footer && (
              <div className="mt-8 border-t border-border pt-5 text-sm text-fg-subtle">
                {footer}
              </div>
            )}
          </div>
          <BrandPanel />
        </div>
      </div>
    </PublicLayout>
  );
}
