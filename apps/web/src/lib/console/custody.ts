import type { CustodyStep, LegState } from "@/design";
import type { OrganizationType, ShipmentStatus } from "@/lib/api/types";

/** A custody movement reduced to the roles at each end and its status. */
export interface CustodyMovement {
  fromRole?: OrganizationType;
  toRole?: OrganizationType;
  status: ShipmentStatus;
}

interface LegSummary {
  state: LegState;
  label?: string;
}

function summarize(movements: CustodyMovement[]): LegSummary {
  if (!movements.length) return { state: "none" };
  const count = (status: ShipmentStatus) => movements.filter((m) => m.status === status).length;
  const accepted = count("accepted");
  const pending = count("pending");
  const rejected = count("rejected");
  const state: LegState = accepted ? "accepted" : pending ? "pending" : "rejected";
  if (movements.length === 1) return { state };
  const parts = [
    accepted && `${accepted} accepted`,
    pending && `${pending} in transit`,
    rejected && `${rejected} rejected`,
  ].filter(Boolean);
  return { state, label: parts.join(" · ") };
}

export interface CustodyOptions {
  /** Whether dispensing is known and how: a count for staff, "withheld" on public pages. */
  dispensed: number | "withheld";
}

/**
 * Builds the four-stage trail from forward movements (manufacturer → distributor → pharmacy).
 * Returns and pharmacy-to-pharmacy transfers are not forward legs and are left out.
 */
export function custodySteps(
  movements: CustodyMovement[],
  { dispensed }: CustodyOptions,
): CustodyStep[] {
  const leg = (from: OrganizationType, to: OrganizationType) =>
    summarize(movements.filter((m) => m.fromRole === from && m.toRole === to));
  let toDistributor = leg("manufacturer", "distributor");
  // Staff only see movements involving their own organization. Stock leaving a distributor proves
  // the distributor held it, even when the inbound leg is outside the viewer's scope.
  if (toDistributor.state === "none" && movements.some((m) => m.fromRole === "distributor"))
    toDistributor = { state: "accepted", label: "Held stock" };
  // Manufacturers may also ship straight to a pharmacy.
  const toPharmacy = summarize(
    movements.filter(
      (m) =>
        m.toRole === "pharmacy" && (m.fromRole === "distributor" || m.fromRole === "manufacturer"),
    ),
  );
  // Dispensing is private on public pages, but it can only have happened once a pharmacy holds stock.
  const dispensedStep: CustodyStep =
    dispensed === "withheld"
      ? { stage: "dispensed", state: toPharmacy.state === "accepted" ? "withheld" : "none" }
      : dispensed > 0
        ? { stage: "dispensed", state: "accepted", label: `${dispensed} dispensed` }
        : { stage: "dispensed", state: "none" };
  return [
    { stage: "manufacturer", state: "accepted" },
    { stage: "distributor", ...toDistributor },
    { stage: "pharmacy", ...toPharmacy },
    dispensedStep,
  ];
}
