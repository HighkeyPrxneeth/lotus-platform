// The "Who it's for" section of the landing page: one card per role in the network, each tinted in
// that role's color.
import {
  Factory,
  FilePen,
  KeyRound,
  Megaphone,
  ScanLine,
  ScrollText,
  Smartphone,
  Truck,
} from "lucide-react";
import type { ReactNode } from "react";

interface RoleCard {
  /** Matches a [data-role] tint in tokens.css. */
  role: string;
  title: string;
  body: string;
  icon: ReactNode;
}

const roles: RoleCard[] = [
  {
    role: "patient",
    title: "Patients",
    body: "Recall alerts on your own phone, with no account. Answer anonymously in under a minute.",
    icon: <Smartphone />,
  },
  {
    role: "guardian",
    title: "Guardians",
    body: "Hold one share of a friend’s vault key, so they can recover if their phone is lost.",
    icon: <KeyRound />,
  },
  {
    role: "manufacturer",
    title: "Manufacturers",
    body: "Register each lot with its certificate of analysis, then ship with two-sided custody.",
    icon: <Factory />,
  },
  {
    role: "distributor",
    title: "Distributors",
    body: "Accept only what arrived and send to approved pharmacies. Recalled lots can’t ship.",
    icon: <Truck />,
  },
  {
    role: "pharmacy",
    title: "Pharmacies",
    body: "Dispense against a one-time code. A recalled pack is blocked at the counter.",
    icon: <ScanLine />,
  },
  {
    role: "prescriber",
    title: "Prescribers",
    body: "Issue single-use permits, so a patient’s prescriptions can’t be linked together.",
    icon: <FilePen />,
  },
  {
    role: "regulator",
    title: "Safety authorities",
    body: "Recall a lot and block it everywhere at once, then read anonymous responses and reports.",
    icon: <Megaphone />,
  },
  {
    role: "auditor",
    title: "Operators and auditors",
    body: "Approve members, invite staff, and check every committed operation in the journal.",
    icon: <ScrollText />,
  },
];

/** Everyone in the chain, each in their role color: the same tints the apps use. */
export function Roles() {
  return (
    <section aria-labelledby="roles-title" className="mx-auto w-full max-w-6xl px-4 sm:px-6">
      <p className="text-sm font-semibold text-accent-text">Who it’s for</p>
      <h2
        id="roles-title"
        className="mt-2 max-w-2xl text-3xl font-bold tracking-[-0.025em] text-balance text-fg"
      >
        One network, with an app for every role.
      </h2>
      <p className="mt-3 max-w-2xl text-lg text-fg-muted">
        Every organization gets a workspace shaped to its job. Patients never appear by name,
        anywhere.
      </p>
      <ul className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {roles.map((card) => (
          <li
            key={card.role}
            data-role={card.role}
            className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-5 shadow-sm"
          >
            <span className="flex size-10 items-center justify-center rounded-[12px] bg-role text-on-role [&_svg]:size-5">
              {card.icon}
            </span>
            <h3 className="text-lg font-semibold text-fg">{card.title}</h3>
            <p className="text-base text-fg-muted">{card.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
