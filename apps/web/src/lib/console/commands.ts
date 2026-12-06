// Plain-English names for ledger commands (registerLot becomes "Lot registered"), shown in the
// activity feeds, the audit journal and the auditor's overview.

/** Human labels for ledger command names, used in activity feeds and the audit journal. */
const labels: Record<string, string> = {
  createOrganization: "Organization created",
  registerActor: "Staff member enrolled",
  revokeActor: "Access revoked",
  registerDocument: "Document registered",
  registerLot: "Lot registered",
  ship: "Shipment sent",
  receive: "Shipment resolved",
  shrinkage: "Loss recorded",
  quarantine: "Stock quarantined",
  issuePermit: "Permit issued",
  transferPermit: "Permit transferred",
  dispense: "Medicine dispensed",
  dispenseBatch: "Batch dispensed",
  recall: "Recall issued",
  acknowledge: "Recall acknowledged",
  report: "Side-effect reported",
};

/**
 * The label for a command. A name without one is spelled out from its camelCase form, so
 * "sealPending" becomes "Seal pending": a space before each capital, then all lowercase except
 * the first letter.
 */
export function commandLabel(command: string): string {
  if (labels[command]) return labels[command];
  const words = command.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
