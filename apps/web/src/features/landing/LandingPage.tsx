// The public home page: a hero with the two main ways in (patient app and pack check), then live
// network numbers, how it works, who uses it, entry cards and the technology it is built on.
import { ArrowRight, Check, ScanLine } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/design";
import { PublicLayout } from "@/app/public/PublicLayout";
import { BuiltOn } from "./BuiltOn";
import { EntryCards } from "./EntryCards";
import { HeroVisual } from "./HeroVisual";
import { HowItWorks } from "./HowItWorks";
import { NetworkStrip } from "./NetworkStrip";
import { Roles } from "./Roles";

const heroPoints = ["No patient accounts", "Matched on the phone", "Proofs checked on the ledger"];

export default function LandingPage() {
  return (
    <PublicLayout>
      <Hero />

      <div className="grid gap-24 pb-24">
        <NetworkStrip />
        <HowItWorks />
        <Roles />
        <EntryCards />
        <BuiltOn />
      </div>
    </PublicLayout>
  );
}

function Hero() {
  return (
    <section className="relative isolate overflow-hidden">
      {/* Background: a faint grid that fades out downward, and a soft glow behind the heading. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(var(--grid-line)_1px,transparent_1px),linear-gradient(90deg,var(--grid-line)_1px,transparent_1px)] bg-[size:40px_40px] [mask-image:radial-gradient(ellipse_70%_60%_at_50%_0%,black,transparent)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute top-[-18rem] left-1/2 -z-10 h-[36rem] w-[64rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,var(--accent-soft),transparent)] opacity-90"
      />
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 pt-14 pb-24 sm:px-6 sm:pt-20 lg:grid-cols-[minmax(0,1fr)_480px] lg:gap-12 lg:pb-28">
        <div className="text-center lg:text-left">
          <p className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-sm text-fg-muted shadow-xs">
            <span className="size-1.5 rounded-full bg-accent" aria-hidden />
            Lot-level traceability with private recalls
          </p>
          <h1 className="mt-6 text-[40px] leading-[44px] font-bold tracking-[-0.035em] text-balance text-fg sm:text-5xl sm:leading-[56px] lg:text-[48px] lg:leading-[54px]">
            Medicine you can trace.
            <span className="block text-accent-text">Recalls that find you, privately.</span>
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-lg text-fg-muted lg:mx-0">
            LOTUS follows every medicine lot from manufacturer to pharmacy on a shared ledger. When
            a lot is recalled, patients’ own phones work out whether it affects them, without anyone
            learning who they are.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3 lg:justify-start">
            <Button asChild size="lg" trailingIcon={<ArrowRight aria-hidden />}>
              <Link to="/patient">Open the patient app</Link>
            </Button>
            <Button asChild size="lg" variant="secondary" leadingIcon={<ScanLine aria-hidden />}>
              <Link to="/verify">Verify a pack</Link>
            </Button>
          </div>
          <ul className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-fg-muted lg:justify-start">
            {heroPoints.map((point) => (
              <li key={point} className="flex items-center gap-1.5">
                <Check className="size-4 text-accent-text" aria-hidden />
                {point}
              </li>
            ))}
          </ul>
        </div>
        <HeroVisual />
      </div>
    </section>
  );
}
