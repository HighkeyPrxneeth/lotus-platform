// The supply journey's screenshot gallery: every supply section for each role, at desktop (1440)
// and phone (390) widths in light and dark, plus key dialogs and counter states. It also fails the
// run on horizontal scrolling, at those widths and at 360px.
import { writeFileSync } from "node:fs";
import type { Browser, Page } from "playwright";
import {
  issuePrescription,
  stockLot,
  type Client,
  type PatientFixture,
  type StaffKey,
} from "./api.ts";
import type { Stack } from "./stack.ts";
import { collectProblems, goTo, log, openContext, pasteCode, signIn } from "./ui.ts";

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
  auditor: ["inventory"],
};

interface GalleryOptions {
  browser: Browser;
  stack: Stack;
  staff: Record<StaffKey, Client>;
  orgs: Record<StaffKey, string>;
  network: string;
  outDir: string;
  problems: string[];
  lot: { id: string; code: string; lotNumber: string };
}

/** A signed-in page for one role, width and theme, with its naming and screenshot helpers. */
interface RolePage {
  page: Page;
  /** The file name stem for a screen, such as `pharmacy-counter-390-dark`. */
  label: (name: string) => string;
  /** Takes a full-page screenshot and lists it in the gallery's index. */
  shot: (name: string) => Promise<void>;
}

/** Prescriptions for the counter screens, and the next unused patient code number. */
interface CounterCodes {
  refills: PatientFixture;
  shortA: PatientFixture;
  shortB: PatientFixture;
  nextIndex: number;
}

const ROLE_SECTION_ENTRIES = () => Object.entries(ROLE_SECTIONS) as [StaffKey, string[]][];

/** The text on a pack's barcode, as the pharmacy scans it at the counter. */
const packCode = (lotNumber: string, code: string) =>
  JSON.stringify({ code, lotNumber, namespace: "NDC" });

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
  const codes: CounterCodes = {
    refills: await issuePrescription(staff.clinic, lot.code, "400", network),
    shortA: await issuePrescription(staff.clinic, lot.code, "50", network),
    shortB: await issuePrescription(staff.clinic, lot.code, "5", network),
    // A patient code is good for one fill, so every capture takes the next number.
    nextIndex: 100,
  };

  for (const width of [1440, 390])
    for (const theme of ["light", "dark"] as const)
      for (const [role, sections] of ROLE_SECTION_ENTRIES()) {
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
        const rolePage: RolePage = { page, label, shot };
        await captureSections(rolePage, sections, problems);
        if (role === "manufacturer") await captureManufacturerDialogs(rolePage, outDir);
        if (role === "pharmacy") await captureCounterStates(rolePage, codes, lot, problems);
        await context.close();
      }
  writeFileSync(`${outDir}/index.txt`, manifest.join("\n"));
  log(`${manifest.length} screens captured`);

  await checkNarrowWidth(browser, stack, problems);
}

/** Each of the role's sections, once its heading shows and it has settled. */
async function captureSections(
  { page, label, shot }: RolePage,
  sections: string[],
  problems: string[],
) {
  for (const section of sections) {
    await goTo(page, section);
    await page.getByRole("heading", { level: 1 }).waitFor();
    await page.waitForTimeout(350);
    await checkOverflow(page, label(section), problems);
    await shot(section);
  }
}

/** The register-lot dialog, a lot's detail sheet, and the new-shipment dialog. */
async function captureManufacturerDialogs({ page, label, shot }: RolePage, outDir: string) {
  await goTo(page, "lots");
  await page.getByRole("button", { name: "Register lot" }).first().click();
  await shot("register-lot");
  await page.keyboard.press("Escape");
  await page.getByText("Amoxicillin 500 mg").locator("visible=true").first().click();
  await page.getByRole("dialog").waitFor();
  await page.locator('[role="dialog"] h2').first().waitFor();
  // Viewport only, and not listed in the index.
  await page.screenshot({ path: `${outDir}/${label("lot-detail")}.png` });
  await page.keyboard.press("Escape");
  await goTo(page, "shipments");
  await page.getByRole("button", { name: "New shipment" }).first().click();
  await shot("new-shipment");
}

/** The counter: a fill and its receipt, a recalled lot, and a batch that fails on item 2. */
async function captureCounterStates(
  { page, label, shot }: RolePage,
  codes: CounterCodes,
  lot: GalleryOptions["lot"],
  problems: string[],
) {
  await goTo(page, "counter");
  await pasteCode(page, "Paste the patient code", codes.refills.code(codes.nextIndex++));
  await pasteCode(page, "Paste the pack code", packCode(lot.lotNumber, lot.code));
  await page.getByLabel("Quantity in base units").fill("2");
  await shot("counter-confirm");
  await page.getByRole("button", { name: "Dispense" }).click();
  await page.getByRole("img", { name: "Signed dispense receipt" }).waitFor();
  await checkOverflow(page, label("counter-receipt"), problems);
  await shot("counter-receipt");
  await page.getByRole("button", { name: "Next patient" }).click();

  // LSN-8802 is the lot the main journey recalled.
  await pasteCode(page, "Paste the patient code", codes.refills.code(codes.nextIndex++));
  await pasteCode(page, "Paste the pack code", packCode("LSN-8802", "0172-3759"));
  await page.getByText("Recalled lot. Do not dispense.").first().waitFor();
  await shot("counter-recalled");
  await page.reload();

  await page.getByRole("tab", { name: "Batch" }).click();
  const items = page.getByRole("list", { name: "Queued fills" }).getByRole("listitem");
  const queue = async (code: string, units: string, position: number) => {
    await pasteCode(page, "Paste the patient code", code);
    await pasteCode(page, "Paste the pack code", packCode(lot.lotNumber, lot.code));
    await page.getByLabel("Quantity in base units").fill(units);
    await page.getByRole("button", { name: "Add to batch" }).click();
    await items.nth(position - 1).waitFor();
  };
  // shortB holds 5 units, so asking for 9 makes item 2 fail the whole batch.
  await queue(codes.shortA.code(codes.nextIndex++), "3", 1);
  await queue(codes.shortB.code(codes.nextIndex++), "9", 2);
  await page.getByRole("button", { name: "Submit 2 as one batch" }).click();
  await page.getByText("Item 2 stopped the batch").first().waitFor();
  await checkOverflow(page, label("counter-batch-failed"), problems);
  await shot("counter-batch-failed");
  await page.getByRole("button", { name: "Clear", exact: true }).click();
}

/**
 * Every section at 360px, the narrowest supported width, in one context: each role signs in,
 * is checked, and signs out again through the API (a logout needs the session's CSRF token).
 */
async function checkNarrowWidth(browser: Browser, stack: Stack, problems: string[]) {
  const narrow = await openContext(browser, stack.web, { width: 360 });
  for (const [role, sections] of ROLE_SECTION_ENTRIES()) {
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
