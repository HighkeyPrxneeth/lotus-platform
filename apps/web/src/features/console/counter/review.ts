/**
 * The pharmacy counter's safety review: the six checks a pharmacist sees before a fill, the one
 * reason (if any) that blocks it, and the most units it may take. Pure functions, no network.
 */
import type { Lot, Permit, Recall, Stock, Workspace } from "@/lib/api/types";
import type { PatientCode } from "@/lib/console/counter-code";
import { formatDate, formatQuantity, isExpired } from "@/lib/format";
import { daysUntil, lotState, stockOf, toUnits } from "@/lib/console/supply";

/**
 * One fill waiting in the batch queue. It holds the permit secret (the private value that proves
 * the patient holds the prescription), so it is only ever stored in sealed drafts: the per-user
 * draft store the server encrypts at rest.
 */
export interface QueuedFill {
  key: string;
  lotId: string;
  permitId: string;
  permitSecret: string;
  commitment: string;
  quantity: string;
}

/**
 * How one check came out. "ledger" means the counter can't see enough to decide, so the ledger
 * decides when the fill commits (it is neither a pass nor a failure).
 */
export type CheckState = "pass" | "warn" | "fail" | "ledger";

export interface FillCheck {
  id: string;
  label: string;
  detail: string;
  state: CheckState;
}

interface FillBlock {
  title: string;
  detail: string;
  /** The pack in hand must leave the shelf, not just this fill. */
  quarantine?: boolean;
}

interface FillReview {
  checks: FillCheck[];
  /** Set when the fill must not proceed. The dispense action is unavailable. */
  block: FillBlock | null;
  /** Most units this fill can take, when everything needed to know that is visible. */
  limit: bigint;
}

/** Everything the checks and the block reason are worked out from, gathered once. */
interface FillFacts {
  lot: Lot;
  /** The prescription, when this pharmacy can see it (only after it has filled it once). */
  permit: Permit | undefined;
  recall: Recall | undefined;
  /** This pharmacy's stock record for the lot, if it holds any. */
  stock: Stock | undefined;
  /** Units of this lot on the shelf, less what the batch queue already claims. Never below 0. */
  available: bigint;
  /** Units left on the prescription, less what the queue claims. Null when the permit is hidden. */
  balance: bigint | null;
  /** The patient's one-time code was already spent, or is already in the queue. */
  reused: boolean;
  /** The pack is a different product from the one prescribed. */
  wrongProduct: boolean;
  /** Days until the lot expires (0 or less once it has expired). */
  daysLeft: number;
}

/** Lots this close to expiry still pass, with a warning. */
const NEAR_EXPIRY_DAYS = 30;

/** Units already claimed by queued fills that match. */
function queuedUnits(queue: QueuedFill[], match: (fill: QueuedFill) => boolean): bigint {
  let total = 0n;
  for (const fill of queue) {
    if (match(fill)) total += BigInt(fill.quantity);
  }
  return total;
}

const atLeastZero = (value: bigint) => (value > 0n ? value : 0n);

function gatherFacts(
  workspace: Workspace,
  code: PatientCode,
  lot: Lot,
  queue: QueuedFill[],
): FillFacts {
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
  const wrongProduct =
    permit !== undefined && (permit.code !== lot.code || permit.namespace !== lot.namespace);
  const daysLeft = daysUntil(lot.expiry);
  return { lot, permit, recall, stock, available, balance, reused, wrongProduct, daysLeft };
}

function productCheck({ lot, permit, wrongProduct }: FillFacts): FillCheck {
  const check = { id: "product", label: "Product" };
  if (!permit) {
    return {
      ...check,
      detail: `${lot.name}. Matched to the prescription at commit.`,
      state: "ledger",
    };
  }
  if (wrongProduct) {
    return {
      ...check,
      detail: `The prescription is for ${permit.namespace} ${permit.code}.`,
      state: "fail",
    };
  }
  return { ...check, detail: `${lot.name} matches the prescription.`, state: "pass" };
}

function expiryCheck({ lot, daysLeft }: FillFacts): FillCheck {
  let detail: string;
  if (daysLeft <= 0) {
    detail = `Expired ${formatDate(lot.expiry)}.`;
  } else {
    detail = `${formatDate(lot.expiry)}, ${daysLeft} ${daysLeft === 1 ? "day" : "days"} left.`;
  }
  let state: CheckState;
  if (isExpired(lot.expiry)) state = "fail";
  else if (daysLeft <= NEAR_EXPIRY_DAYS) state = "warn";
  else state = "pass";
  return { id: "expiry", label: "Expiry", detail, state };
}

function balanceCheck({ permit, balance }: FillFacts): FillCheck {
  const check = { id: "balance", label: "Prescription balance" };
  if (!permit) {
    return {
      ...check,
      detail: "First fill here. The ledger checks the balance at commit.",
      state: "ledger",
    };
  }
  const expired = isExpired(permit.expiry);
  const detail = expired
    ? `Expired ${formatDate(permit.expiry)}.`
    : `${formatQuantity(balance!)} of ${formatQuantity(permit.quantity)} units remain.`;
  return { ...check, detail, state: expired || balance === 0n ? "fail" : "pass" };
}

/** The six rows shown under "Confirm", in display order. */
function buildChecks(facts: FillFacts): FillCheck[] {
  const { lot, stock, available } = facts;
  return [
    productCheck(facts),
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
    expiryCheck(facts),
    balanceCheck(facts),
    {
      id: "stock",
      label: "Your stock",
      detail: stock
        ? `${formatQuantity(available)} available units of this lot.`
        : "Your pharmacy hasn’t accepted this lot.",
      state: available > 0n ? "pass" : "fail",
    },
  ];
}

/** A recalled or expired lot blocks the fill, and the pack itself must go to quarantine. */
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
 * The single reason the fill must stop, or null. Only one reason is shown, so the rules are
 * checked in priority order and the first match wins.
 */
function blockReason(facts: FillFacts): FillBlock | null {
  const { lot, recall, permit, reused, wrongProduct, balance, available } = facts;
  // 1. The lot itself is recalled or expired.
  const lotProblem = lotBlock(lot, recall);
  if (lotProblem) return lotProblem;
  // 2. The patient's one-time code was already spent.
  if (reused) {
    return {
      title: "This code was already used.",
      detail: "Each code works once. Ask the patient to open a fresh code.",
    };
  }
  // 3. The pack doesn't match the prescription.
  if (wrongProduct) {
    return { title: "Wrong product.", detail: "This pack doesn’t match the prescription." };
  }
  // 4. The prescription has expired.
  if (permit && isExpired(permit.expiry)) {
    return { title: "Prescription expired.", detail: "The patient needs a new prescription." };
  }
  // 5. Nothing is left on the prescription.
  if (balance === 0n) {
    return { title: "No balance left.", detail: "This prescription has been fully filled." };
  }
  // 6. This pharmacy has none of this lot to give.
  if (available === 0n) {
    return {
      title: "No stock of this lot.",
      detail: "Choose a pack from a lot you hold, or accept the incoming shipment.",
    };
  }
  return null;
}

/**
 * Everything the pharmacist confirms before dispensing. A pharmacy can only see a permit once it
 * has filled it, so a first fill reports those rows as "ledger": checked at commit, not here.
 * Units already in the batch queue are subtracted, so a queue can't promise more than exists.
 */
export function reviewFill(
  workspace: Workspace,
  code: PatientCode,
  lot: Lot,
  queue: QueuedFill[] = [],
): FillReview {
  const facts = gatherFacts(workspace, code, lot, queue);
  const { balance, available } = facts;
  return {
    checks: buildChecks(facts),
    block: blockReason(facts),
    // The smaller of what the prescription allows and what is on the shelf.
    limit: balance !== null && balance < available ? balance : available,
  };
}
