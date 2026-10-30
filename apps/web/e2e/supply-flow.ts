/**
 * Drives the supply chain through the real UI against a real API: a manufacturer, a distributor
 * and a pharmacy in separate browser contexts, checking the ledger after each commitment. Then it
 * captures every supply section at 1440 and 390 in both themes, and fails on console errors or
 * horizontal scrolling at 360px.
 *
 *   npm run e2e:supply -w apps/web
 *
 * Uses a throwaway ledger on E2E_API_PORT (8801) and E2E_WEB_PORT (5181). Screenshots go to
 * apps/web/test-results/supply. Set CHROMIUM_PATH to use a system browser.
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "playwright";
import { canonical } from "@lotus/domain/crypto";
import { issuePrescription, seedConsortium, stockLot } from "./support/api.ts";
import { exceptionFlows } from "./support/exceptions.ts";
import { captureGallery } from "./support/gallery.ts";
import { startStack } from "./support/stack.ts";
import {
  choose,
  collectProblems,
  fileUpload,
  goTo,
  log,
  openContext,
  pasteInto,
  signIn,
  stockFor,
  toastSays,
} from "./support/ui.ts";

const outDir = resolve(fileURLToPath(import.meta.url), "../../test-results/supply");
mkdirSync(outDir, { recursive: true });

const PACK = { code: "0093-3109", lot: "AMX-2411", name: "Amoxicillin 500 mg" };
const packCode = (lot: string, code: string) =>
  JSON.stringify({ code, lotNumber: lot, namespace: "NDC" });

const stack = await startStack(
  Number(process.env.E2E_API_PORT ?? 8801),
  Number(process.env.E2E_WEB_PORT ?? 5181),
);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const problems: string[] = [];

const snap = (page: Page, name: string) =>
  page.screenshot({ path: `${outDir}/${name}.png`, fullPage: true });

const handover = (page: Page, state: string) =>
  page.locator(`[data-handover="${state}"]`).waitFor();

try {
  const { orgs, staff } = await seedConsortium(stack.api);
  const network = (await staff.pharmacy.workspace()).network as string;
  log("consortium seeded through the API");

  const contexts = {
    manufacturer: await openContext(browser, stack.web),
    distributor: await openContext(browser, stack.web),
    pharmacy: await openContext(browser, stack.web),
  };
  const manufacturer = await signIn(contexts.manufacturer, "manufacturer");
  const distributor = await signIn(contexts.distributor, "distributor");
  const pharmacy = await signIn(contexts.pharmacy, "pharmacy");
  collectProblems(manufacturer, "manufacturer", problems);
  collectProblems(distributor, "distributor", problems);
  collectProblems(pharmacy, "pharmacy", problems);

  /* Empty states teach the next step. */
  await goTo(manufacturer, "lots");
  await manufacturer.getByText("Register your first lot").first().waitFor();
  await snap(manufacturer, "empty-lots-1440-light");
  await goTo(distributor, "outgoing");
  await distributor.getByText("No stock to forward").first().waitFor();
  await goTo(pharmacy, "inventory");
  await pharmacy.getByText("No stock on record").first().waitFor();
  log("empty states shown");

  /* Register a lot, with inline validation and a certificate. */
  await manufacturer.getByRole("button", { name: "Register lot" }).first().click();
  await manufacturer.getByRole("dialog").getByRole("button", { name: "Register lot" }).click();
  await manufacturer.getByText("Enter the product code.").first().waitFor();
  assert.equal((await staff.manufacturer.workspace()).lots.length, 0);
  await manufacturer.getByLabel("Product code").fill(PACK.code);
  await manufacturer.getByLabel("Medicine name").fill(PACK.name);
  await manufacturer.getByLabel("Lot number").fill(PACK.lot);
  const nextYear = new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10);
  await manufacturer.getByLabel("Expiry date").fill(nextYear);
  await manufacturer.getByLabel("Initial base units").fill("1200");
  await manufacturer
    .getByLabel("Certificate of analysis")
    .setInputFiles(fileUpload("amx-2411-coa.txt", "Certificate of analysis for AMX-2411"));
  await manufacturer.getByText("SHA-256").first().waitFor();
  await manufacturer.getByRole("dialog").getByRole("button", { name: "Register lot" }).click();
  await toastSays(manufacturer, "Lot registered");
  const lot = (await staff.manufacturer.workspace()).lots[0];
  assert.equal(lot.lotNumber, PACK.lot);
  assert.ok(lot.documentId, "the certificate is attached to the lot");
  assert.equal((await stockFor(staff.manufacturer, lot.id)).available, "1200");
  log("lot registered with a verified certificate");

  /* The detail sheet opens on the fresh lot, with a printable pack QR. */
  const detail = manufacturer.getByRole("dialog");
  await detail.getByRole("heading", { name: "Pack QR" }).waitFor();
  await detail.getByRole("img", { name: /Pack code for lot/ }).waitFor();
  const [certificate] = await Promise.all([
    manufacturer.waitForEvent("download"),
    detail.getByRole("button", { name: "Verify & download" }).click(),
  ]);
  assert.equal(certificate.suggestedFilename(), "amx-2411-coa.txt");
  await detail.getByText("Digest verified").first().waitFor();
  await snap(manufacturer, "lot-detail-1440-light");
  await manufacturer.emulateMedia({ media: "print" });
  await manufacturer.screenshot({ path: `${outDir}/pack-label-print.png` });
  await manufacturer.emulateMedia({ media: "screen" });
  await manufacturer.keyboard.press("Escape");
  log("lot detail: certificate digest verified, pack label printable");

  /* Ship to the distributor with a manifest. */
  await goTo(manufacturer, "shipments");
  await manufacturer.getByRole("button", { name: "New shipment" }).first().click();
  await choose(manufacturer, "Stock to send", /Amoxicillin/);
  await choose(manufacturer, "Distributor", /Northline/);
  await manufacturer.getByLabel("Quantity in base units").fill("5000");
  await manufacturer.getByRole("button", { name: "Commit shipment" }).click();
  await manufacturer.getByText("Only 1,200 units are available.").first().waitFor();
  await manufacturer.getByLabel("Quantity in base units").fill("400");
  await manufacturer
    .getByLabel("Shipping manifest")
    .setInputFiles(fileUpload("manifest-001.txt", "400 units AMX-2411"));
  await manufacturer.getByText("When this commits").first().waitFor();
  await manufacturer.getByRole("button", { name: "Commit shipment" }).click();
  await toastSays(manufacturer, "Shipment committed");
  assert.equal((await stockFor(staff.manufacturer, lot.id)).inTransit, "400");
  log("shipped 400 units; they sit in transit");

  /* The distributor accepts and sees what that does to stock first. */
  await goTo(distributor, "incoming");
  await distributor.getByRole("button", { name: "Accept 400 units" }).first().click();
  const accept = distributor.getByRole("dialog");
  await accept.getByText("Your available stock").first().waitFor();
  await snap(distributor, "incoming-accept-1440-light");
  assert.ok((await accept.innerText()).includes("400"));
  await accept.getByRole("button", { name: "Accept shipment" }).click();
  await toastSays(distributor, "Custody accepted");
  assert.equal((await stockFor(staff.distributor, lot.id)).available, "400");
  log("distributor accepted custody");

  /* Forward to the pharmacy. */
  await goTo(distributor, "outgoing");
  await distributor.getByRole("button", { name: "Forward stock" }).first().click();
  await choose(distributor, "Stock to send", /Amoxicillin/);
  await choose(distributor, "Pharmacy", /Northside/);
  await distributor.getByLabel("Quantity in base units").fill("250");
  await distributor.getByRole("button", { name: "Commit shipment" }).click();
  await toastSays(distributor, "Shipment committed");
  log("distributor forwarded 250 units");

  await goTo(pharmacy, "incoming");
  await pharmacy.getByRole("button", { name: "Accept 250 units" }).first().click();
  await pharmacy.getByRole("dialog").getByRole("button", { name: "Accept shipment" }).click();
  await toastSays(pharmacy, "Custody accepted");
  assert.equal((await stockFor(staff.pharmacy, lot.id)).available, "250");
  log("pharmacy accepted custody");

  /* A single fill: handover stays locked until the ledger commits. */
  const patient = await issuePrescription(staff.clinic, PACK.code, "90", network);
  await goTo(pharmacy, "counter");
  await handover(pharmacy, "locked");
  await pasteInto(pharmacy, "Paste the patient code", '{"nonsense":true}');
  await pharmacy.getByText("This isn’t a LOTUS patient code.").first().waitFor();
  await pasteInto(pharmacy, "Paste the patient code", patient.code(0));
  await pasteInto(pharmacy, "Paste the pack code", packCode(PACK.lot, PACK.code));
  await pharmacy.locator('[data-check="recall"][data-state="pass"]').waitFor();
  await pharmacy.locator('[data-check="stock"][data-state="pass"]').waitFor();
  await pharmacy.getByLabel("Quantity in base units").fill("30");
  await snap(pharmacy, "counter-confirm-1440-light");
  await pharmacy.route("**/api/commands", async (route) => {
    await new Promise((done) => setTimeout(done, 700));
    await route.continue();
  });
  await pharmacy.getByRole("button", { name: "Dispense" }).click();
  await handover(pharmacy, "committing");
  assert.equal(await pharmacy.getByRole("img", { name: "Signed dispense receipt" }).count(), 0);
  await handover(pharmacy, "released");
  await pharmacy.unroute("**/api/commands");
  await pharmacy.getByRole("img", { name: "Signed dispense receipt" }).waitFor();
  await snap(pharmacy, "counter-receipt-1440-light");
  const after = await staff.pharmacy.workspace();
  assert.equal((await stockFor(staff.pharmacy, lot.id)).available, "220");
  assert.equal(after.receipts.length, 1);
  assert.equal(after.permits[0].balance, "60");

  const { receipt } = await staff.pharmacy.call(`/receipts/${after.receipts[0].id}`);
  const feed = await staff.pharmacy.call("/public/feed");
  const { signature, ...content } = receipt;
  const key = await crypto.subtle.importKey(
    "jwk",
    feed.receiptKey,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
  assert.ok(
    await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      Buffer.from(signature, "base64"),
      new TextEncoder().encode(canonical(content)),
    ),
    "the receipt signature verifies against the public receipt key",
  );
  log("single fill: locked until commit, then a receipt with a valid signature");

  /* Reusing the same code is refused before it reaches the ledger. */
  await pharmacy.getByRole("button", { name: "Next patient" }).click();
  await pasteInto(pharmacy, "Paste the patient code", patient.code(0));
  await pasteInto(pharmacy, "Paste the pack code", packCode(PACK.lot, PACK.code));
  await pharmacy.getByText("This code was already used.").first().waitFor();
  await handover(pharmacy, "blocked");
  log("a spent code is blocked at the counter");

  /* A batch: one invalid item fails it all, and the screen names the item. */
  await pharmacy.reload();
  await pharmacy.getByRole("tab", { name: "Batch" }).click();
  const small = await issuePrescription(staff.clinic, PACK.code, "5", network);
  const queued = pharmacy.getByRole("list", { name: "Queued fills" }).getByRole("listitem");
  const queueFill = async (code: string, units: string, position: number) => {
    await pasteInto(pharmacy, "Paste the patient code", code);
    await pasteInto(pharmacy, "Paste the pack code", packCode(PACK.lot, PACK.code));
    await pharmacy.getByLabel("Quantity in base units").fill(units);
    await pharmacy.getByRole("button", { name: "Add to batch" }).click();
    await queued.nth(position - 1).waitFor();
  };
  await queueFill(patient.code(2), "10", 1);
  await queueFill(small.code(0), "20", 2);
  await pharmacy.reload();
  await pharmacy.getByRole("tab", { name: "Batch" }).click();
  await queued.nth(1).waitFor();
  log("the batch queue survives a reload (encrypted drafts)");
  const before = await stockFor(staff.pharmacy, lot.id);
  await pharmacy.getByRole("button", { name: "Submit 2 as one batch" }).click();
  await pharmacy.getByText("Item 2 stopped the batch").first().waitFor();
  await pharmacy
    .getByText(/Quantity exceeds the prescription balance/)
    .first()
    .waitFor();
  assert.equal(await pharmacy.locator('[data-failed="true"]').count(), 1);
  await snap(pharmacy, "counter-batch-failed-1440-light");
  assert.equal((await stockFor(staff.pharmacy, lot.id)).available, before.available);
  log("batch: item 2 failed, nothing recorded, the screen names it");

  await pharmacy.getByRole("button", { name: "Remove item 2" }).click();
  await queueFill(small.code(1), "5", 2);
  await pharmacy.getByRole("button", { name: "Submit 2 as one batch" }).click();
  await pharmacy.getByText("Batch committed: 2 fills").first().waitFor();
  await snap(pharmacy, "counter-batch-done-1440-light");
  assert.equal((await stockFor(staff.pharmacy, lot.id)).available, "205");
  assert.equal((await staff.pharmacy.workspace()).receipts.length, 3);
  await pharmacy.getByRole("button", { name: "Next receipt" }).click();
  await pharmacy.getByText("Receipt 2 of 2").first().waitFor();
  await pharmacy.getByRole("button", { name: "Done" }).click();
  log("batch: corrected and committed all-or-nothing");

  /* A recalled lot is visibly blocked. */
  const recalled = await stockLot(
    staff,
    orgs,
    {
      name: "Lisinopril 10 mg",
      code: "0172-3759",
      lotNumber: "LSN-8802",
      quantity: "800",
      expiryDays: 400,
    },
    "120",
  );
  await staff.authority.command("recall", {
    lotId: recalled.id,
    classification: 2,
    reason: "Tablet dissolution below specification.",
    instructions: "Stop dispensing and quarantine remaining stock.",
  });
  const recallPatient = await issuePrescription(staff.clinic, recalled.code, "30", network);
  await pharmacy.reload();
  await pasteInto(pharmacy, "Paste the patient code", recallPatient.code(0));
  await pasteInto(pharmacy, "Paste the pack code", packCode(recalled.lotNumber, recalled.code));
  await pharmacy.getByText("Recalled lot. Do not dispense.").first().waitFor();
  await handover(pharmacy, "blocked");
  await pharmacy.locator('[data-check="recall"][data-state="fail"]').waitFor();
  assert.equal(await pharmacy.getByRole("button", { name: "Dispense" }).count(), 0);
  await snap(pharmacy, "counter-recalled-1440-light");
  await pharmacy.getByRole("link", { name: "Open inventory" }).click();
  await pharmacy.getByRole("button", { name: /Quarantine Lisinopril/ }).click();
  await pharmacy.getByRole("dialog").getByRole("button", { name: "Use all" }).click();
  await pharmacy.getByRole("button", { name: "Quarantine units" }).click();
  await toastSays(pharmacy, "Stock quarantined");
  assert.equal((await stockFor(staff.pharmacy, recalled.id)).quarantine, "120");
  log("recalled lot blocked at the counter, then pulled into quarantine");

  await exceptionFlows({
    manufacturer,
    distributor,
    pharmacy,
    staff,
    orgs,
    lot,
    patient,
    network,
  });

  for (const context of Object.values(contexts)) await context.close();

  await captureGallery({ browser, stack, staff, orgs, network, outDir, problems, lot });

  if (problems.length) {
    console.error(problems.join("\n"));
    process.exitCode = 1;
  } else console.log(`Supply flow passed. Screens in ${outDir}`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser.close();
  stack.stop();
}
