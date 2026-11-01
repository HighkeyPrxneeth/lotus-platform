import type { Lot, Permit, Recall, Stock, Workspace } from "@/lib/api/types";
import type { PatientCode } from "@/lib/console/counter-code";
import { formatDate, formatQuantity, isExpired } from "@/lib/format";
import { daysUntil, lotState, stockOf, toUnits } from "@/lib/console/supply";

/** One fill waiting in the batch queue. Holds the permit secret, so it stays in sealed drafts. */
export interface QueuedFill {
  key: string;
  lotId: string;
  permitId: string;
  permitSecret: string;
  commitment: string;
  quantity: string;
}

export type CheckState = "pass" | "warn" | "fail" | "ledger";

export interface FillCheck {
  id: string;
  label: string;
  detail: string;
  state: CheckState;
}

export interface FillBlock {
  title: string;
  detail: string;
  /** The pack in hand must leave the shelf, not just this fill. */
  quarantine?: boolean;
}

export interface FillReview {
  checks: FillCheck[];
  /** Set when the fill must not proceed. The dispense action is unavailable. */
  block: FillBlock | null;
  /** Most units this fill can take, when everything needed to know that is visible. */
  limit: bigint;
  stock?: Stock;
  permit?: Permit;
  recall?: Recall;
}

const NEAR_EXPIRY_DAYS = 30;

const queuedUnits = (queue: QueuedFill[], match: (fill: QueuedFill) => boolean) =>
  queue.filter(match).reduce((total, fill) => total + BigInt(fill.quantity), 0n);

const atLeastZero = (value: bigint) => (value > 0n ? value : 0n);

function lotBlock(lot: Lot, recall: Recall | undefined): FillBlock | null {
  const state = lotState(lot);
  if (state === "recalled")
    return {
      title: "Recalled lot. Do not dispense.",
      quarantine: true,
      detail: recall?.reason
        ? `${recall.reason} Move this pack to quarantine.`
        : "Move this pack to quarantine.",
    };
  if (state === "expired")
    return {
      title: "Expired lot. Do not dispense.",
      quarantine: true,
      detail: `This lot expired on ${formatDate(lot.expiry)}. Move this pack to quarantine.`,
    };
  return null;
}

/**
 * Everything the pharmacist confirms before dispensing. A pharmacy can only see a permit once it
 * has filled it, so a first fill reports those rows as "ledger": checked at commit, not here.
 */
export function reviewFill(
  workspace: Workspace,
  code: PatientCode,
  lot: Lot,
  queue: QueuedFill[] = [],
): FillReview {
  const stock = stockOf(workspace, lot.id);
  const permit = workspace.permits.find((item) => item.id === code.permitId);
  const recall = workspace.recalls.find((item) => item.lotId === lot.id);
  const available = atLeastZero(
    toUnits(stock?.available) - queuedUnits(queue, (fill) => fill.lotId === lot.id),
  );
  const balance = permit
    ? atLeastZero(
        toUnits(permit.balance) - queuedUnits(queue, (fill) => fill.permitId === permit.id),
      )
    : null;
  const reused =
    workspace.receipts.some((receipt) => receipt.commitment === code.commitment) ||
    queue.some((fill) => fill.commitment === code.commitment);
  const wrongProduct = permit && (permit.code !== lot.code || permit.namespace !== lot.namespace);
  const days = daysUntil(lot.expiry);

  const checks: FillCheck[] = [
    {
      id: "product",
      label: "Product",
      detail: !permit
        ? `${lot.name}. Matched to the prescription at commit.`
        : wrongProduct
          ? `The prescription is for ${permit.namespace} ${permit.code}.`
          : `${lot.name} matches the prescription.`,
      state: !permit ? "ledger" : wrongProduct ? "fail" : "pass",
    },
    {
      id: "lot",
      label: "Lot",
      detail: `${lot.lotNumber}, from ${lot.manufacturer}`,
      state: "pass",
    },
    {
      id: "recall",
      label: "Recall status",
      detail: lot.recallId ? "Recalled by the safety authority." : "No recall on this lot.",
      state: lot.recallId ? "fail" : "pass",
    },
    {
      id: "expiry",
      label: "Expiry",
      detail:
        days <= 0
          ? `Expired ${formatDate(lot.expiry)}.`
          : `${formatDate(lot.expiry)}, ${days} ${days === 1 ? "day" : "days"} left.`,
      state: isExpired(lot.expiry) ? "fail" : days <= NEAR_EXPIRY_DAYS ? "warn" : "pass",
    },
    {
      id: "balance",
      label: "Prescription balance",
      detail: !permit
        ? "First fill here. The ledger checks the balance at commit."
        : isExpired(permit.expiry)
          ? `Expired ${formatDate(permit.expiry)}.`
          : `${formatQuantity(balance!)} of ${formatQuantity(permit.quantity)} units remain.`,
      state: !permit ? "ledger" : isExpired(permit.expiry) || balance === 0n ? "fail" : "pass",
    },
    {
      id: "stock",
      label: "Your stock",
      detail: stock
        ? `${formatQuantity(available)} available units of this lot.`
        : "Your pharmacy hasn’t accepted this lot.",
      state: available > 0n ? "pass" : "fail",
    },
  ];

  const block =
    lotBlock(lot, recall) ??
    (reused
      ? {
          title: "This code was already used.",
          detail: "Each code works once. Ask the patient to open a fresh code.",
        }
      : wrongProduct
        ? { title: "Wrong product.", detail: "This pack doesn’t match the prescription." }
        : permit && isExpired(permit.expiry)
          ? { title: "Prescription expired.", detail: "The patient needs a new prescription." }
          : balance === 0n
            ? { title: "No balance left.", detail: "This prescription has been fully filled." }
            : available === 0n
              ? {
                  title: "No stock of this lot.",
                  detail: "Choose a pack from a lot you hold, or accept the incoming shipment.",
                }
              : null);

  return {
    checks,
    block,
    limit: balance !== null && balance < available ? balance : available,
    stock,
    permit,
    recall,
  };
}
