// Turns a lot's shipments into the four steps of the custody trail (see CustodyTrail in the
// design system).
import type { CustodyStep, LegState } from "@/design";
import type { OrganizationType, ShipmentStatus } from "@/lib/api/types";

/** A custody movement reduced to the roles at each end and its status. */
interface CustodyMovement {
  fromRole?: OrganizationType;
  toRole?: OrganizationType;
  status: ShipmentStatus;
}

interface LegSummary {
  state: LegState;
  label?: string;
}

/**
 * One leg's state and label from all the shipments on it. Any accepted shipment makes the leg
 * accepted; otherwise any pending one makes it pending; otherwise it was rejected. With several
 * shipments the label counts each outcome, such as "2 accepted · 1 in transit".
 */
function summarize(movements: CustodyMovement[]): LegSummary {
  if (!movements.length) return { state: "none" };
  const count = (status: ShipmentStatus) =>
    movements.filter((movement) => movement.status === status).length;
  const accepted = count("accepted");
  const pending = count("pending");
  const rejected = count("rejected");

  let state: LegState;
  if (accepted) state = "accepted";
  else if (pending) state = "pending";
  else state = "rejected";
  if (movements.length === 1) return { state };

  const parts: string[] = [];
  if (accepted) parts.push(`${accepted} accepted`);
  if (pending) parts.push(`${pending} in transit`);
  if (rejected) parts.push(`${rejected} rejected`);
  return { state, label: parts.join(" · ") };
}

interface CustodyOptions {
  /** Whether dispensing is known and how: a count for staff, "withheld" on public pages. */
  dispensed: number | "withheld";
}

/**
 * The last step. Dispensing is private on public pages, but it can only have happened once a
 * pharmacy holds stock.
 */
function dispensedStep(dispensed: number | "withheld", toPharmacy: LegSummary): CustodyStep {
  if (dispensed === "withheld")
    return { stage: "dispensed", state: toPharmacy.state === "accepted" ? "withheld" : "none" };
  if (dispensed > 0)
    return { stage: "dispensed", state: "accepted", label: `${dispensed} dispensed` };
  return { stage: "dispensed", state: "none" };
}

/**
 * Builds the four-stage trail from forward movements (manufacturer → distributor → pharmacy).
 * Returns and pharmacy-to-pharmacy transfers are not forward legs and are left out.
 */
export function custodySteps(
  movements: CustodyMovement[],
  { dispensed }: CustodyOptions,
): CustodyStep[] {
  let toDistributor = summarize(
    movements.filter(
      (movement) => movement.fromRole === "manufacturer" && movement.toRole === "distributor",
    ),
  );
  // Staff only see movements involving their own organization. Stock leaving a distributor proves
  // the distributor held it, even when the inbound leg is outside the viewer's scope.
  if (
    toDistributor.state === "none" &&
    movements.some((movement) => movement.fromRole === "distributor")
  )
    toDistributor = { state: "accepted", label: "Held stock" };
  // Manufacturers may also ship straight to a pharmacy.
  const toPharmacy = summarize(
    movements.filter(
      (movement) =>
        movement.toRole === "pharmacy" &&
        (movement.fromRole === "distributor" || movement.fromRole === "manufacturer"),
    ),
  );
  return [
    { stage: "manufacturer", state: "accepted" },
    { stage: "distributor", ...toDistributor },
    { stage: "pharmacy", ...toPharmacy },
    dispensedStep(dispensed, toPharmacy),
  ];
}
