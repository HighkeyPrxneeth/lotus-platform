// The custody trail: a lot's path from manufacturer to distributor to pharmacy to patient, with the
// state of each handover. Shown in lot and shipment details, the verify page and the landing page.
import { Factory, Lock, Pill, Store, Warehouse } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../cn";
import { StatusPill } from "./StatusPill";
import type { Tone } from "./Badge";

export type CustodyStage = "manufacturer" | "distributor" | "pharmacy" | "dispensed";
/**
 * State of the leg that arrives at a stage. For the manufacturer it describes registration.
 * "withheld" marks a step that exists but is private by design (patient dispensing on the public page).
 */
export type LegState = "accepted" | "pending" | "rejected" | "none" | "withheld";

export interface CustodyStep {
  stage: CustodyStage;
  state: LegState;
  /** Replaces the default state label, e.g. "2 accepted". */
  label?: string;
  /** Small line under the label: a date, count or organization. */
  detail?: ReactNode;
}

/** The name and icon shown for each stage. */
const stageInfo: Record<CustodyStage, { name: string; icon: ReactNode }> = {
  manufacturer: { name: "Manufacturer", icon: <Factory aria-hidden /> },
  distributor: { name: "Distributor", icon: <Warehouse aria-hidden /> },
  pharmacy: { name: "Pharmacy", icon: <Store aria-hidden /> },
  dispensed: { name: "Dispensed", icon: <Pill aria-hidden /> },
};

/** The color of the state label for each leg state. */
const stateTone: Record<LegState, Tone> = {
  accepted: "success",
  pending: "warning",
  rejected: "danger",
  none: "neutral",
  withheld: "neutral",
};

/** The state label when the step does not give its own. */
function defaultLabel(stage: CustodyStage, state: LegState) {
  if (state === "accepted") {
    // An accepted leg reads differently at the two ends of the trail.
    if (stage === "manufacturer") return "Registered";
    if (stage === "dispensed") return "Dispensed";
    return "Accepted";
  }
  if (state === "pending") return "In transit";
  if (state === "rejected") return "Rejected";
  if (state === "withheld") return "Private";
  return "Not yet";
}

/** The circle for each stage: solid when done, dashed while pending or private. */
const nodeStyles: Record<LegState, string> = {
  accepted: "border-accent bg-accent-soft text-accent-text",
  pending: "border-warning border-dashed bg-warning-soft text-warning-text",
  rejected: "border-danger bg-danger-soft text-danger-text",
  none: "border-border-strong bg-surface text-fg-subtle",
  withheld: "border-border-strong border-dashed bg-surface-2 text-fg-subtle",
};

/** The connecting line to the next stage, styled by the state of that next leg. */
const legStyles: Record<LegState, string> = {
  accepted: "border-accent border-solid",
  pending: "border-warning border-dashed",
  rejected: "border-danger border-dashed",
  none: "border-border-strong border-solid",
  withheld: "border-fg-subtle/50 border-dotted",
};

export interface CustodyTrailProps {
  steps: CustodyStep[];
  className?: string;
}

/**
 * One stage of the trail: its circle, name and state, plus the line to the next stage. The line
 * runs down to the next stage in the vertical layout and across in the horizontal one.
 */
function TrailStep({ step, next }: { step: CustodyStep; next: CustodyStep | undefined }) {
  const info = stageInfo[step.stage];
  const label = step.label ?? defaultLabel(step.stage, step.state);
  return (
    <li className="relative flex gap-3 pb-5 last:pb-0 @md:flex-col @md:items-center @md:gap-2 @md:pb-0 @md:text-center">
      {next && (
        <span
          aria-hidden
          className={cn(
            "absolute border-0",
            "left-[15px] top-9 bottom-1 border-l-2",
            "@md:left-[calc(50%+22px)] @md:right-[calc(-50%+22px)] @md:top-[15px] @md:bottom-auto @md:border-l-0 @md:border-t-2",
            legStyles[next.state],
          )}
        />
      )}
      <span
        className={cn(
          "relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full border-[1.5px] [&_svg]:size-4",
          nodeStyles[step.state],
        )}
      >
        {info.icon}
        {/* A small lock badge marks a step that is private by design. */}
        {step.state === "withheld" && (
          <span className="absolute -right-1 -bottom-1 flex size-4 items-center justify-center rounded-full border border-border bg-surface text-fg-subtle [&_svg]:size-2.5">
            <Lock aria-hidden />
          </span>
        )}
      </span>
      <div className="flex min-w-0 flex-col items-start gap-1 pt-1 @md:items-center @md:pt-0">
        <span className="text-sm font-medium text-fg">{info.name}</span>
        <StatusPill tone={stateTone[step.state]}>{label}</StatusPill>
        {step.detail && <span className="text-xs text-fg-subtle">{step.detail}</span>}
      </div>
    </li>
  );
}

/**
 * Manufacturer → Distributor → Pharmacy → Dispensed, with the state of each leg. Horizontal when
 * its container is wide enough, vertical in narrow containers (phones, side panels).
 */
export function CustodyTrail({ steps, className }: CustodyTrailProps) {
  return (
    // @container makes the layout follow this element's own width, not the screen's (a container
    // query), so the trail also stacks inside a narrow side panel on a wide screen.
    <div className={cn("@container", className)}>
      <ol className="grid gap-0 @md:grid-cols-4" aria-label="Custody trail">
        {steps.map((step, index) => (
          <TrailStep key={step.stage} step={step} next={steps[index + 1]} />
        ))}
      </ol>
    </div>
  );
}
