// The "Start here" cards on the landing page: one link each to the staff console, the patient app
// and the public pack check.
import { ArrowUpRight, Building2, ScanLine, Smartphone } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";

const entries: { to: string; title: string; body: string; icon: ReactNode; meta: string }[] = [
  {
    to: "/login",
    title: "Staff console",
    body: "Register lots, move stock with two-sided custody, dispense against permits and issue recalls.",
    icon: <Building2 />,
    meta: "For invited organizations",
  },
  {
    to: "/patient",
    title: "Patient app",
    body: "An encrypted vault on your phone. Show a one-time code at the counter, get recall alerts privately.",
    icon: <Smartphone />,
    meta: "No account, works offline",
  },
  {
    to: "/verify",
    title: "Verify a pack",
    body: "Scan or type a product code and lot to see registration, expiry, recalls and custody.",
    icon: <ScanLine />,
    meta: "Public, no sign-in",
  },
];

export function EntryCards() {
  return (
    <section aria-labelledby="entry-title" className="mx-auto w-full max-w-6xl px-4 sm:px-6">
      <h2 id="entry-title" className="text-sm font-medium text-fg-subtle">
        Start here
      </h2>
      <ul className="mt-4 grid gap-3 md:grid-cols-3">
        {entries.map((entry) => (
          <li key={entry.to}>
            <Link
              to={entry.to}
              className="group flex h-full flex-col rounded-xl border border-border bg-surface p-5 shadow-xs transition-[border-color,box-shadow] duration-150 ease-out hover:border-border-strong hover:shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="flex size-9 items-center justify-center rounded-lg border border-border bg-surface-2 text-fg-muted transition-colors group-hover:text-accent-text [&_svg]:size-[18px]">
                  {entry.icon}
                </span>
                <ArrowUpRight
                  className="size-4 text-fg-subtle transition-transform duration-150 ease-out group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-fg"
                  aria-hidden
                />
              </div>
              <h3 className="mt-5 text-lg font-semibold text-fg">{entry.title}</h3>
              <p className="mt-1.5 flex-1 text-base text-fg-muted">{entry.body}</p>
              <p className="mt-5 text-sm text-fg-subtle">{entry.meta}</p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
