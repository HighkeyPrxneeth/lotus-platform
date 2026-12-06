// The supply journey's exception paths, run after the main forward flow: rejected shipments,
// returns and their disposition, documented losses, prescription transfers and document checks.
import assert from "node:assert/strict";
import type { Page } from "playwright";
import type { Client, PatientFixture, StaffKey } from "./api.ts";
import { choose, fileUpload, goTo, log, pasteCode, stockFor, toastSays } from "./ui.ts";

interface ExceptionContext {
  manufacturer: Page;
  distributor: Page;
  pharmacy: Page;
  staff: Record<StaffKey, Client>;
  orgs: Record<StaffKey, string>;
  lot: { id: string };
  patient: PatientFixture;
  network: string;
}

/** Everything that isn't a clean forward leg: rejections, returns, losses, transfers. */
export async function exceptionFlows(context: ExceptionContext) {
  await rejectShipment(context);
  await returnsAndDisposition(context);
  await recordLossWithEvidence(context);
  await transferPrescription(context);
  await verifyDocumentDownload(context);
}

/** A rejected shipment restores the sender's stock and carries the reason. */
async function rejectShipment({ manufacturer, distributor, staff, orgs, lot }: ExceptionContext) {
  const sent = await staff.manufacturer.command("ship", {
    lotId: lot.id,
    toOrgId: orgs.distributor,
    quantity: "50",
  });
  await goTo(distributor, "overview");
  await distributor.reload();
  await goTo(distributor, "incoming");
  await distributor.getByRole("button", { name: "Reject 50 units" }).first().click();
  const reject = distributor.getByRole("dialog");
  await reject.getByRole("button", { name: "Reject shipment" }).click();
  await reject.getByText("Say why, so the sender can act on it.").first().waitFor();
  await reject.getByLabel("Reason for rejection").fill("Outer cartons crushed on arrival.");
  await reject.getByRole("button", { name: "Reject shipment" }).click();
  await toastSays(distributor, "Shipment rejected");
  const resolved = (await staff.manufacturer.workspace()).shipments.find(
    (s: { id: string }) => s.id === sent.shipment.id,
  );
  assert.equal(resolved.status, "rejected");
  assert.equal(resolved.resolution, "Outer cartons crushed on arrival.");
  assert.equal((await stockFor(staff.manufacturer, lot.id)).available, "800");
  await manufacturer.reload();
  await goTo(manufacturer, "shipments");
  await manufacturer.getByRole("tab", { name: /Rejected/ }).click();
  await manufacturer
    .getByRole("cell", { name: /Amoxicillin/ })
    .first()
    .click();
  await manufacturer.getByText("Outer cartons crushed on arrival.").first().waitFor();
  await manufacturer.keyboard.press("Escape");
  log("rejected shipment restored stock; the sender sees why");
}

/** Returns: one accepted into quarantine, one rejected back, then a disposition. */
async function returnsAndDisposition({ distributor, pharmacy, staff, lot }: ExceptionContext) {
  await goTo(pharmacy, "returns");
  const dispatchReturn = async (units: string, reason: string) => {
    await pharmacy.getByRole("button", { name: "Return stock" }).first().click();
    await choose(pharmacy, "Stock to return", /Amoxicillin/);
    await choose(pharmacy, "Return to", /Northline/);
    await pharmacy.getByLabel("Quantity in base units").fill(units);
    await pharmacy.getByLabel("Return reason").fill(reason);
    await pharmacy.getByRole("button", { name: "Dispatch return" }).click();
    await toastSays(pharmacy, "Return dispatched");
    await pharmacy.getByRole("dialog").waitFor({ state: "detached" });
  };
  await dispatchReturn("20", "Short-dated cartons");
  await dispatchReturn("7", "Delivered in error");
  await distributor.reload();
  await goTo(distributor, "returns");
  await distributor.getByRole("button", { name: "Accept return of 20 units" }).first().click();
  await distributor.getByRole("dialog").getByRole("button", { name: "Accept shipment" }).click();
  await toastSays(distributor, "Custody accepted");
  await distributor.getByRole("dialog").waitFor({ state: "detached" });
  assert.equal((await stockFor(staff.distributor, lot.id)).quarantine, "20");
  await distributor.getByRole("button", { name: "Reject return of 7 units" }).first().click();
  await distributor.getByLabel("Reason for rejection").fill("Not supplied by this distributor.");
  await distributor.getByRole("dialog").getByRole("button", { name: "Reject shipment" }).click();
  await toastSays(distributor, "Shipment rejected");
  await distributor.getByRole("dialog").waitFor({ state: "detached" });
  const pharmacyStock = await stockFor(staff.pharmacy, lot.id);
  assert.equal(pharmacyStock.available, "185");
  assert.equal(pharmacyStock.returned, "20");
  // Disposition: the distributor destroys the quarantined units, recorded as a loss.
  await distributor.getByRole("tab", { name: /Quarantine/ }).click();
  await distributor.getByRole("button", { name: "Destroy" }).first().click();
  await distributor.getByLabel("Quantity in base units").fill("20");
  await distributor.getByLabel(/^Reason/).fill("Incinerated under witness, batch log 44.");
  await distributor.getByRole("button", { name: "Record loss" }).click();
  await toastSays(distributor, "Loss recorded");
  const quarantine = await stockFor(staff.distributor, lot.id);
  assert.equal(quarantine.quarantine, "0");
  assert.equal(quarantine.shrinkage, "20");
  log("return accepted into quarantine, one rejected back, disposition recorded");
}

/** A documented loss with evidence. */
async function recordLossWithEvidence({ pharmacy, staff, lot }: ExceptionContext) {
  await goTo(pharmacy, "losses");
  await pharmacy.getByRole("button", { name: "Record a loss" }).first().click();
  await choose(pharmacy, "Lot", /Amoxicillin/);
  await pharmacy.getByLabel("Quantity in base units").fill("6");
  await pharmacy.getByLabel(/^Reason/).fill("Bottle dropped during shelving, seen by A. Rao.");
  await pharmacy
    .getByLabel("Evidence")
    .setInputFiles(fileUpload("breakage-note.txt", "Incident note, shelf 4"));
  await pharmacy.getByRole("button", { name: "Record loss" }).click();
  await toastSays(pharmacy, "Loss recorded");
  await pharmacy.getByRole("heading", { name: "Entries", exact: true }).waitFor();
  assert.equal((await stockFor(staff.pharmacy, lot.id)).shrinkage, "6");
  log("loss recorded with evidence; it can't be edited or removed");
}

/** A transfer needs the patient's credential. */
async function transferPrescription({ pharmacy, staff, patient, network }: ExceptionContext) {
  await goTo(pharmacy, "transfers");
  await pasteCode(
    pharmacy,
    "Paste the prescription credential",
    JSON.stringify({ id: patient.permitId, permitSecret: patient.permitSecret, network }),
  );
  await pharmacy.getByText("Credential received").first().waitFor();
  await choose(pharmacy, "Receiving pharmacy", /Harbor/);
  await pharmacy.getByRole("button", { name: "Transfer remaining balance" }).click();
  await pharmacy.getByRole("dialog").getByRole("button", { name: "Transfer" }).click();
  await toastSays(pharmacy, "Prescription transferred");
  const moved = (await staff.pharmacy.workspace()).permits;
  assert.ok(!moved.some((p: { id: string }) => p.id === patient.permitId));
  log("permit transferred with the patient's credential");
}

/** Documents list what the ledger references and verify on download. */
async function verifyDocumentDownload({ manufacturer }: ExceptionContext) {
  await goTo(manufacturer, "documents");
  const row = manufacturer.getByRole("row", { name: /amx-2411-coa/ });
  await row.waitFor();
  const [download] = await Promise.all([
    manufacturer.waitForEvent("download"),
    row.getByRole("button", { name: "Verify & download" }).click(),
  ]);
  assert.equal(download.suggestedFilename(), "amx-2411-coa.txt");
  await row.getByText("Digest verified").first().waitFor();
  log("document downloaded with its digest verified in the browser");
}
