import { writeFileSync } from "node:fs";
import type { Browser, Page } from "playwright";
import { issuePrescription, stockLot, type Client, type StaffKey } from "./api.ts";
import type { Stack } from "./stack.ts";
import { collectProblems, goTo, log, openContext, signIn } from "./ui.ts";

const ROLE_SECTIONS: Partial<Record<StaffKey, string[]>> = {
  manufacturer: ["overview", "lots", "shipments", "inventory", "returns", "losses", "documents"],
  distributor: ["overview", "incoming", "outgoing", "inventory", "returns", "losses", "documents"],
  pharmacy: [
    "overview",
    "incoming",
    "counter",
    "inventory",
    "returns",
    "losses",
    "transfers",
    "documents",
  ],
};

export interface GalleryOptions {
  browser: Browser;
  stack: Stack;
  staff: Record<StaffKey, Client>;
  orgs: Record<StaffKey, string>;
  network: string;
  outDir: string;
  problems: string[];
  lot: { id: string; code: string; lotNumber: string };
}

const packCode = (lotNumber: string, code: string) =>
  JSON.stringify({ code, lotNumber, namespace: "NDC" });

async function paste(page: Page, label: string, value: string) {
  await page.getByLabel(label).fill(value);
  await page.getByRole("button", { name: "Use code" }).click();
}

async function checkOverflow(page: Page, label: string, problems: string[]) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) problems.push(`${label}: ${overflow}px horizontal scroll`);
}

/** Adds lots in the states the screens need to show, through the real custody commands. */
async function dressLedger({ staff, orgs }: GalleryOptions) {
  await stockLot(
    staff,
    orgs,
    {
      name: "Metformin 850 mg",
      code: "0378-7185",
      lotNumber: "MTF-5521",
      quantity: "600",
      expiryDays: 21,
    },
    "90",
  );
  const atorvastatin = await staff.manufacturer.command("registerLot", {
    name: "Atorvastatin 20 mg",
    namespace: "NDC",
    code: "0071-0156",
    lotNumber: "ATV-3307",
    quantity: "2400",
    expiry: Math.floor(Date.now() / 1000) + 720 * 86_400,
  });
  await staff.manufacturer.command("ship", {
    lotId: atorvastatin.lot.id,
    toOrgId: orgs.distributor,
    quantity: "300",
  });
  const lisinopril = (await staff.pharmacy.workspace()).lots.find(
    (lot: { lotNumber: string }) => lot.lotNumber === "LSN-8802",
  );
  await staff.pharmacy.command("quarantine", { lotId: lisinopril.id, quantity: "120" });
  const amoxicillin = (await staff.pharmacy.workspace()).lots.find(
    (lot: { lotNumber: string }) => lot.lotNumber === "AMX-2411",
  );
  const pending = await staff.distributor.command("ship", {
    lotId: amoxicillin.id,
    toOrgId: orgs.pharmacy,
    quantity: "60",
  });
  return { pendingId: pending.shipment.id };
}

export async function captureGallery(options: GalleryOptions) {
  const { browser, stack, staff, network, outDir, problems, lot } = options;
  await dressLedger(options);
  const manifest: string[] = [];
  let commitment = 100;
  const refills = await issuePrescription(staff.clinic, lot.code, "400", network);
  const shortA = await issuePrescription(staff.clinic, lot.code, "50", network);
  const shortB = await issuePrescription(staff.clinic, lot.code, "5", network);

  for (const width of [1440, 390])
    for (const theme of ["light", "dark"] as const)
      for (const [role, sections] of Object.entries(ROLE_SECTIONS) as [StaffKey, string[]][]) {
        const context = await openContext(browser, stack.web, { width, theme });
        const page = await signIn(context, role);
        const label = (name: string) => `${role}-${name}-${width}-${theme}`;
        collectProblems(page, `${role}-${width}-${theme}`, problems);
        const shot = async (name: string) => {
          await page.waitForTimeout(250);
          const file = `${label(name)}.png`;
          await page.screenshot({ path: `${outDir}/${file}`, fullPage: true });
          manifest.push(file);
        };
        for (const section of sections) {
          await goTo(page, section);
          await page.getByRole("heading", { level: 1 }).waitFor();
          await page.waitForTimeout(350);
          await checkOverflow(page, label(section), problems);
          await shot(section);
        }

        if (role === "manufacturer") {
          await goTo(page, "lots");
          await page.getByRole("button", { name: "Register lot" }).first().click();
          await shot("register-lot");
          await page.keyboard.press("Escape");
          await page.getByText("Amoxicillin 500 mg").locator("visible=true").first().click();
          await page.getByRole("dialog").waitFor();
          await page.locator('[role="dialog"] h2').first().waitFor();
          await page.screenshot({ path: `${outDir}/${label("lot-detail")}.png` });
          await page.keyboard.press("Escape");
          await goTo(page, "shipments");
          await page.getByRole("button", { name: "New shipment" }).first().click();
          await shot("new-shipment");
        }
        if (role === "pharmacy") {
          await goTo(page, "counter");
          await paste(page, "Paste the patient code", refills.code(commitment++));
          await paste(page, "Paste the pack code", packCode(lot.lotNumber, lot.code));
          await page.getByLabel("Quantity in base units").fill("2");
          await shot("counter-confirm");
          await page.getByRole("button", { name: "Dispense" }).click();
          await page.getByRole("img", { name: "Signed dispense receipt" }).waitFor();
          await checkOverflow(page, label("counter-receipt"), problems);
          await shot("counter-receipt");
          await page.getByRole("button", { name: "Next patient" }).click();

          await paste(page, "Paste the patient code", refills.code(commitment++));
          await paste(page, "Paste the pack code", packCode("LSN-8802", "0172-3759"));
          await page.getByText("Recalled lot. Do not dispense.").first().waitFor();
          await shot("counter-recalled");
          await page.reload();

          await page.getByRole("tab", { name: "Batch" }).click();
          const items = page.getByRole("list", { name: "Queued fills" }).getByRole("listitem");
          const queue = async (code: string, units: string, position: number) => {
            await paste(page, "Paste the patient code", code);
            await paste(page, "Paste the pack code", packCode(lot.lotNumber, lot.code));
            await page.getByLabel("Quantity in base units").fill(units);
            await page.getByRole("button", { name: "Add to batch" }).click();
            await items.nth(position - 1).waitFor();
          };
          await queue(shortA.code(commitment++), "3", 1);
          await queue(shortB.code(commitment++), "9", 2);
          await page.getByRole("button", { name: "Submit 2 as one batch" }).click();
          await page.getByText("Item 2 stopped the batch").first().waitFor();
          await checkOverflow(page, label("counter-batch-failed"), problems);
          await shot("counter-batch-failed");
          await page.getByRole("button", { name: "Clear", exact: true }).click();
        }
        await context.close();
      }
  writeFileSync(`${outDir}/index.txt`, manifest.join("\n"));
  log(`${manifest.length} screens captured`);

  const narrow = await openContext(browser, stack.web, { width: 360 });
  for (const [role, sections] of Object.entries(ROLE_SECTIONS) as [StaffKey, string[]][]) {
    const page = await signIn(narrow, role);
    collectProblems(page, `${role}-360`, problems);
    for (const section of sections) {
      await goTo(page, section);
      await page.waitForTimeout(300);
      await checkOverflow(page, `${role}-${section}-360`, problems);
    }
    await page.request.post("/api/logout", {
      data: {},
      headers: {
        "X-CSRF-Token": await page.evaluate(async () => {
          const response = await fetch("/api/session");
          return ((await response.json()) as { csrf: string }).csrf;
        }),
      },
    });
    await page.close();
  }
  await narrow.close();
  log("no horizontal scrolling at 360px");
}
