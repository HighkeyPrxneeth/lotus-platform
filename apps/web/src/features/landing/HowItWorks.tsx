// The "How it works" section of the landing page: the five steps from custody to an anonymous
// recall response, grouped by where each one happens.
import { BellRing, Fingerprint, Pill, ShieldAlert, Truck } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/design";

interface Step {
  title: string;
  body: string;
  icon: ReactNode;
  where: "ledger" | "device";
}

/** In order. The first three happen on the ledger and the last two on the patient's phone. */
const steps: Step[] = [
  {
    title: "Custody",
    body: "Each handover from manufacturer to distributor to pharmacy is signed by both sides.",
    icon: <Truck />,
    where: "ledger",
  },
  {
    title: "Dispense",
    body: "The pharmacy records an opaque commitment for the patient. No name, no identifier.",
    icon: <Pill />,
    where: "ledger",
  },
  {
    title: "Recall",
    body: "A regulator recalls the exact lot. Dispensing it is blocked at once, everywhere.",
    icon: <ShieldAlert />,
    where: "ledger",
  },
  {
    title: "Private match",
    body: "Each patient’s phone checks the lot’s commitments locally and learns if it’s affected.",
    icon: <BellRing />,
    where: "device",
  },
  {
    title: "Anonymous proof",
    body: "The patient acknowledges or reports a side effect with a zero-knowledge proof, counted once.",
    icon: <Fingerprint />,
    where: "device",
  },
];

/** The five-step flow, split by where each step happens: on the shared ledger or on the patient's device. */
export function HowItWorks() {
  return (
    <section aria-labelledby="how-title" className="mx-auto w-full max-w-6xl px-4 sm:px-6">
      <div className="max-w-2xl">
        <p className="text-sm font-medium text-accent-text">How it works</p>
        <h2 id="how-title" className="mt-2 text-3xl font-bold tracking-[-0.025em] text-fg">
          The supply chain is shared. Who took what stays private.
        </h2>
        <p className="mt-3 text-lg text-fg-muted">
          Organizations record every lot and handover on a permissioned ledger. Patients appear only
          as commitments that they alone can recognize, so a recall can reach them without anyone
          learning who they are.
        </p>
      </div>

      <div className="mt-10 grid gap-3 lg:grid-cols-[3fr_2fr]">
        <Zone label="Recorded on the shared ledger" tone="ledger">
          {steps.slice(0, 3).map((step, index) => (
            <StepCard key={step.title} step={step} number={index + 1} />
          ))}
        </Zone>
        <Zone label="On the patient’s phone" tone="device">
          {steps.slice(3).map((step, index) => (
            <StepCard key={step.title} step={step} number={index + 4} />
          ))}
        </Zone>
      </div>
      <p className="mt-4 text-sm text-fg-subtle">
        Proofs are verified by the ledger itself; a one-time nullifier stops the same patient from
        being counted twice.
      </p>
    </section>
  );
}

function Zone({
  label,
  tone,
  children,
}: {
  label: string;
  tone: "ledger" | "device";
  children: ReactNode;
}) {
  const columns = tone === "ledger" ? "sm:grid-cols-3" : "sm:grid-cols-2";
  return (
    <div
      className={cn(
        "rounded-xl border p-3",
        tone === "ledger"
          ? "border-border bg-surface-2/60"
          : "border-dashed border-accent/40 bg-accent-soft/50",
      )}
    >
      <div className="flex items-center gap-2 px-1 pb-3 text-xs font-medium text-fg-muted">
        <span
          className={cn("size-1.5 rounded-full", tone === "ledger" ? "bg-fg-subtle" : "bg-accent")}
          aria-hidden
        />
        {label}
      </div>
      <ol className={cn("relative grid gap-3", columns)}>{children}</ol>
    </div>
  );
}

function StepCard({ step, number }: { step: Step; number: number }) {
  return (
    <li className="relative flex flex-col rounded-lg border border-border bg-surface p-4 shadow-xs">
      <div className="flex items-center justify-between">
        <span
          className={cn(
            "flex size-8 items-center justify-center rounded-md border [&_svg]:size-4",
            step.where === "ledger"
              ? "border-border bg-surface-2 text-fg-muted"
              : "border-accent/30 bg-accent-soft text-accent-text",
          )}
        >
          {step.icon}
        </span>
        {/* "01" to "05": with five steps a single leading zero is always enough. */}
        <span className="font-mono text-xs text-fg-subtle tabular-nums">0{number}</span>
      </div>
      <h3 className="mt-4 text-base font-semibold text-fg">{step.title}</h3>
      <p className="mt-1 text-sm leading-relaxed text-fg-muted">{step.body}</p>
    </li>
  );
}
