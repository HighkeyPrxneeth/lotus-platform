import { BellRing, Lock, ShieldAlert } from "lucide-react";
import { Badge, CustodyTrail, StatusPill } from "@/design";

/**
 * Illustrative product composition for the hero: a lot record with its custody trail and, in
 * front, the patient's private recall match. Built from the real components so it stays honest
 * to what the product looks like.
 */
export function HeroVisual() {
  return (
    <div className="relative mx-auto w-full max-w-[640px]" aria-hidden>
      <div className="absolute -inset-x-8 -inset-y-10 -z-10 rounded-[32px] bg-[radial-gradient(ellipse_at_center,var(--accent-soft),transparent_70%)]" />
      <div className="rounded-xl border border-border bg-surface shadow-popover">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="min-w-0">
            <div className="text-base font-semibold text-fg">Amoxicillin 500 mg capsules</div>
            <div className="mt-0.5 font-mono text-xs text-fg-subtle">
              NDC 0093-3109 · lot A24117
            </div>
          </div>
          <StatusPill tone="danger">Recalled</StatusPill>
        </div>
        <div className="px-5 pt-5 pb-6">
          <CustodyTrail
            steps={[
              { stage: "manufacturer", state: "accepted" },
              { stage: "distributor", state: "accepted" },
              { stage: "pharmacy", state: "accepted" },
              { stage: "dispensed", state: "withheld" },
            ]}
          />
        </div>
        <div className="flex items-center justify-between gap-3 rounded-b-xl border-t border-border bg-surface-2/60 px-5 py-3 text-xs text-fg-subtle">
          <span className="flex items-center gap-2">
            <Badge tone="neutral">Example</Badge>
            <span className="font-mono">tx 0x8f3a…b21c · block 1,284</span>
          </span>
        </div>
      </div>

      <div className="relative mt-3 rounded-xl border border-border bg-surface p-4 shadow-popover sm:absolute sm:-bottom-20 sm:-right-4 lg:-right-16 sm:mt-0 sm:w-[300px]">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-danger-soft text-danger [&_svg]:size-4">
            <BellRing />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-fg">
              <ShieldAlert className="size-3.5 text-danger" />A medicine you received is recalled
            </div>
            <p className="mt-1 text-xs text-fg-muted">Class II · Contact your pharmacy today.</p>
            <p className="mt-2.5 flex items-center gap-1.5 text-xs font-medium text-accent-text">
              <Lock className="size-3" />
              Matched on this phone. Nothing was sent.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
