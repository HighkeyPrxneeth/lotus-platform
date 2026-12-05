// The picture beside the landing page heading: an example lot card and a phone showing a recall
// alert. It is decoration only (hidden from screen readers) and uses made-up example data.
import { Bell, Home, Lock, Pill, QrCode, Settings, ShieldCheck, TriangleAlert } from "lucide-react";
import { Badge, CustodyTrail, LogoMark, StatusPill } from "@/design";

/**
 * Illustrative product composition for the hero: a lot record with its custody trail, and in
 * front the patient's phone showing the private recall match. Built from the real components
 * and tokens so it stays honest to what the product looks like, in every theme.
 */
export function HeroVisual() {
  return (
    <div className="relative mx-auto w-full max-w-[480px] sm:h-[600px]" aria-hidden>
      <div className="absolute -inset-10 -z-10 rounded-[48px] bg-[radial-gradient(ellipse_at_center,var(--accent-soft),transparent_68%)]" />
      <LotCard />
      <Phone />
    </div>
  );
}

function LotCard() {
  return (
    <div className="hidden rounded-xl border border-border bg-surface shadow-popover sm:absolute sm:top-20 sm:-left-12 sm:block sm:w-[300px]">
      {/* The phone overlaps the card's right edge, so everything that matters sits on the left. */}
      <div className="border-b border-border py-3.5 pr-20 pl-5">
        <div className="text-base leading-snug font-semibold text-fg">
          Amoxicillin 500 mg capsules
        </div>
        <div className="mt-0.5 font-mono text-xs text-fg-subtle">NDC 0093-3109 · lot A24117</div>
        <StatusPill tone="danger" className="mt-2.5">
          Recalled
        </StatusPill>
      </div>
      <div className="py-5 pr-20 pl-5">
        <CustodyTrail
          steps={[
            { stage: "manufacturer", state: "accepted" },
            { stage: "distributor", state: "accepted" },
            { stage: "pharmacy", state: "accepted" },
            { stage: "dispensed", state: "withheld" },
          ]}
        />
      </div>
      <div className="flex items-center gap-2 rounded-b-xl border-t border-border bg-surface-2/60 px-5 py-3 text-xs text-fg-subtle">
        <Badge tone="neutral">Example</Badge>
        <span className="font-mono">block 1,284</span>
      </div>
    </div>
  );
}

/** The patient app's bottom tabs, with Home selected and a dot on Alerts. */
const tabs = [
  { label: "Home", icon: <Home />, active: true },
  { label: "Medicines", icon: <Pill /> },
  { label: "Code", icon: <QrCode /> },
  { label: "Alerts", icon: <Bell />, badge: true },
  { label: "Settings", icon: <Settings /> },
];

const exampleMedicines = [
  {
    name: "Amoxicillin 500 mg",
    lot: "A24117",
    tone: "danger" as const,
    label: "Recalled",
  },
  {
    name: "Cetirizine 10 mg",
    lot: "C24302",
    tone: "success" as const,
    label: "Verified",
  },
];

/** A phone drawn in CSS, showing the patient app's home screen during a recall. */
function Phone() {
  return (
    <div className="relative mx-auto h-[600px] w-[288px] rounded-[48px] bg-[#0c0f11] p-[10px] shadow-[0_40px_80px_-24px_rgb(16_24_40/0.5)] ring-1 ring-black/10 dark:ring-white/15 sm:absolute sm:top-0 sm:right-0 sm:mx-0">
      <div className="relative flex h-full flex-col overflow-hidden rounded-[38px] bg-bg">
        {/* The camera notch. */}
        <div className="absolute top-2.5 left-1/2 h-[24px] w-[88px] -translate-x-1/2 rounded-full bg-[#0c0f11]" />
        <div className="flex items-center justify-between px-4 pt-11 pb-2.5">
          <span className="flex items-center gap-1.5 text-[13px] font-bold tracking-[0.06em] text-fg">
            <LogoMark className="size-6" />
            LOTUS
          </span>
          <span className="flex size-7 items-center justify-center rounded-[9px] border border-border bg-surface text-fg-muted [&_svg]:size-3.5">
            <Lock />
          </span>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden px-3.5">
          <RecallAlert />
          <CheckedNote />
          <p className="mt-1 px-1 text-[10px] font-semibold tracking-[0.05em] text-fg-subtle uppercase">
            Recent medicines
          </p>
          <RecentMedicines />
        </div>

        <TabBar />
      </div>
    </div>
  );
}

function RecallAlert() {
  return (
    <div className="rounded-[18px] bg-danger-soft p-3.5">
      <div className="flex items-start gap-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-danger-solid text-white [&_svg]:size-4">
          <TriangleAlert />
        </span>
        <div className="min-w-0">
          <p className="text-[10px] font-semibold tracking-[0.06em] text-danger-text uppercase">
            Class II recall
          </p>
          <p className="text-[15px] leading-[19px] font-bold tracking-[-0.01em] text-fg">
            Action needed: 1 medicine recalled
          </p>
        </div>
      </div>
      <p className="mt-2 text-[11.5px] leading-[16px] text-fg-muted">
        Amoxicillin 500 mg, lot A24117. Contact your pharmacy today.
      </p>
      <div className="mt-2.5 flex h-9 items-center justify-center rounded-[11px] bg-danger-solid text-[13px] font-semibold text-white">
        Review recall
      </div>
    </div>
  );
}

function CheckedNote() {
  return (
    <div className="flex items-center gap-2.5 rounded-[16px] border border-border bg-surface p-2.5 shadow-xs">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-accent-soft text-accent-text [&_svg]:size-4">
        <ShieldCheck />
      </span>
      <div className="min-w-0">
        <p className="text-[12.5px] font-semibold text-fg">Checked just now</p>
        <p className="truncate text-[10.5px] text-fg-subtle">Nothing about you was sent.</p>
      </div>
    </div>
  );
}

function RecentMedicines() {
  return (
    <div className="overflow-hidden rounded-[16px] border border-border bg-surface shadow-xs">
      {exampleMedicines.map((medicine) => (
        <div
          key={medicine.lot}
          className="flex items-center gap-2.5 border-b border-border px-2.5 py-2 last:border-b-0"
        >
          <span className="flex size-7 shrink-0 items-center justify-center rounded-[9px] bg-surface-2 text-fg-muted [&_svg]:size-3.5">
            <Pill />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] font-semibold text-fg">{medicine.name}</p>
            <p className="font-mono text-[10px] text-fg-subtle">Lot {medicine.lot}</p>
          </div>
          <StatusPill tone={medicine.tone} className="h-[18px] px-1.5 text-[10px]">
            {medicine.label}
          </StatusPill>
        </div>
      ))}
    </div>
  );
}

function TabBar() {
  return (
    <div className="grid shrink-0 grid-cols-5 border-t border-border bg-surface px-1 pt-2 pb-5">
      {tabs.map((tab) => (
        <div
          key={tab.label}
          className="flex flex-col items-center gap-0.5 text-[9px] font-semibold text-fg-subtle"
        >
          <span
            className={
              "relative flex h-6 w-10 items-center justify-center rounded-full [&_svg]:size-4 " +
              (tab.active ? "bg-accent-soft text-accent-text" : "")
            }
          >
            {tab.icon}
            {tab.badge && (
              <span className="absolute -top-0.5 right-1.5 size-2 rounded-full bg-danger-solid ring-2 ring-surface" />
            )}
          </span>
          <span className={tab.active ? "text-fg" : undefined}>{tab.label}</span>
        </div>
      ))}
    </div>
  );
}
