/**
 * The care, safety and administration journey, end to end: real API, real browser, real proofs.
 *
 *   npm run e2e:care -w apps/web
 *
 * Starts the API on a throwaway data directory and Vite (ports 8802 and 5182 unless
 * LOTUS_E2E_API_PORT / LOTUS_E2E_WEB_PORT are set), seeds through the API, then drives the UI:
 * 1. the operator approves an organization and invites staff;
 * 2. the invited prescriber issues a permit;
 * 3. the regulator imports notices, recalls a lot, sees anonymous acknowledgements and reads a
 *    decrypted report;
 * 4. the auditor reads the audit journal;
 * 5. in the sandbox profile, the regulator replays a notice.
 * Every section is then screenshot into test-results/care at 1440 and 390, light and dark.
 * CHROMIUM_PATH selects a system browser.
 *
 * Seeding reuses the demo's world (scripts/seed) and its proof helpers: patients' anonymous
 * acknowledgements and reports carry real Groth16 zero-knowledge proofs, sent through the API's
 * anonymous relay with no session, as a patient's phone sends them.
 */
import assert from "node:assert/strict";
import { keccak256 } from "ethers";
import { chromium, type Browser, type Page } from "playwright";
import { apiClient } from "../../../scripts/seed/client.ts";
import { captureScreens, screensDir, type Screen } from "./support/care-screens.ts";
import { submitAcknowledgement, submitReport } from "../../../scripts/seed/proofs.ts";
import { apiBase, startApi, startWeb, webBase } from "./support/care-stack.ts";
import { choose, signInAt } from "./support/ui.ts";
import {
  operatorEmail,
  PASSWORD,
  seedWorld,
  staffEmail,
  type Patient,
  type World,
} from "../../../scripts/seed/world.ts";

const announce = (text: string) => console.log(`\n== ${text}`);
const expectText = (page: Page, text: string | RegExp) =>
  page.getByText(text).first().waitFor({ timeout: 15_000 });

/** Anonymous adverse-event reports from seeded patients, so the investigations screen has data. */
async function fileReports(world: World) {
  // No session, like a patient's phone: anonymous answers must not carry anyone's cookie.
  const anonymousClient = apiClient(apiBase);
  const [first, second, third, fourth] = world.patients.get(world.lots.recalled.id)!;
  const narratives: [Patient, number, string][] = [
    [first!, 3, "Rash on both arms two days after starting the tablets."],
    [second!, 4, "Severe dizziness within an hour of each dose. I stopped on day three."],
    [third!, 2, "Mild nausea in the mornings."],
    [world.patients.get(world.lots.underReview.id)![0]!, 5, "Fainted after the second dose."],
    [world.patients.get(world.lots.underReview.id)![1]!, 3, "Stomach pain after meals."],
    [world.patients.get(world.lots.underReview.id)![2]!, 4, "Racing heartbeat at night."],
    [world.patients.get(world.lots.liquid.id)![0]!, 2, "Metallic taste after each dose."],
    [fourth!, 1, "Slight headache on the first day."],
  ];
  for (const [patient, severity, narrative] of narratives)
    await submitReport(anonymousClient, patient, severity, narrative);
}

/** Returns the invited prescriber's signed-in page, which prescriberJourney continues in. */
async function operatorJourney(browser: Browser) {
  announce("Operator approves an organization and invites staff");
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await signInAt(page, webBase, operatorEmail, PASSWORD);
  await page.goto(`${webBase}/console/organizations`);
  await page.getByRole("button", { name: "Approve organization" }).click();
  await page.getByRole("button", { name: "Approve organization" }).last().click();
  await expectText(page, "Enter the organization’s name.");
  await page.getByLabel("Organization name").fill("Riverside Clinic");
  await choose(page, /^Type/, "Prescriber");
  await page.getByLabel("Region code").fill("5");
  await page.getByRole("button", { name: "Approve organization" }).last().click();
  await page.getByRole("cell", { name: /Riverside Clinic/ }).waitFor();

  await page.goto(`${webBase}/console/staff`);
  await expectText(page, "LOTUS doesn’t send email");
  await page.getByRole("button", { name: "Invite staff" }).click();
  await page.getByLabel("Name").fill("Meera Iyer");
  await page.getByLabel("Email").fill("meera@riverside.test");
  await choose(page, /^Organization/, /Riverside Clinic/);
  await page.getByRole("button", { name: "Create invitation" }).click();
  const link = await page.getByRole("textbox", { name: "Invitation link" }).inputValue();
  assert.match(link, /\/join\?invite=/);
  await page.getByRole("img", { name: "Invitation link QR code" }).waitFor();

  const invited = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const joining = await invited.newPage();
  await joining.goto(link);
  await joining.getByLabel("Choose a password", { exact: true }).fill(PASSWORD);
  await joining.locator("button[type=submit]").click();
  await joining.waitForURL("**/console/**");

  await page.reload();
  await page.getByRole("cell", { name: "Meera Iyer" }).waitFor();
  await context.close();
  console.log("  approved Riverside Clinic; Meera Iyer joined from the private link");
  return joining;
}

async function prescriberJourney(page: Page) {
  announce("Prescriber issues a permit");
  await page.goto(`${webBase}/console/prescribe`);
  await page.getByRole("button", { name: "Sign and issue permit" }).click();
  await expectText(page, "Choose a product.");
  await choose(page, /^Product/, /Metrolene/);
  await page.getByLabel("Quantity").fill("90");
  await page.getByRole("button", { name: "Sign and issue permit" }).click();
  await expectText(page, "The permit secret is shown only this once");
  const link = await page.getByRole("textbox", { name: "Patient import link" }).inputValue();
  const encoded = link.split("#permit=")[1]!;
  const credential = JSON.parse(Buffer.from(encoded, "base64url").toString());
  assert.equal(keccak256(credential.permitSecret), credential.holderCommit);
  await page.getByRole("img", { name: /Prescription permit QR/ }).waitFor();
  await page.goto(`${webBase}/console/permits`);
  await page.getByRole("cell", { name: /Metrolene/ }).waitFor();
  assert.equal((await page.content()).includes(credential.permitSecret), false);
  await page.context().close();
  console.log(`  permit ${credential.id} issued; the secret left the page with the handover`);
}

async function regulatorJourney(browser: Browser, world: World) {
  announce("Regulator imports notices, issues a recall, reads the evidence");
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await signInAt(page, webBase, staffEmail("Authority"), PASSWORD);
  await page.goto(`${webBase}/console/imports`);
  await page.getByRole("button", { name: "Import JSON" }).click();
  await page.getByRole("button", { name: "Load sample notices" }).click();
  await page.getByRole("button", { name: "Import and match lots" }).click();
  await page.getByRole("cell", { name: /SAMPLE-0002/ }).waitFor();

  await page.getByRole("cell", { name: /SAMPLE-0003/ }).click();
  await page.getByRole("dialog").getByText("Unresolved").first().waitFor();
  assert.equal(await page.getByRole("link", { name: "Draft a recall" }).count(), 0);
  await page.keyboard.press("Escape");

  await page.getByRole("cell", { name: /SAMPLE-0002/ }).click();
  await page.getByRole("link", { name: "Draft a recall" }).click();
  await page.waitForURL("**/console/recalls**");
  await expectText(page, "Drafted from SAMPLE-0002");
  await page
    .getByLabel("Patient instructions")
    .fill("Stop taking these tablets and return them to your pharmacy.");
  await page.getByRole("button", { name: "Review recall" }).click();
  await page.getByRole("dialog", { name: "Issue this recall?" }).waitFor();
  await page.getByRole("button", { name: "Issue recall" }).click();
  await page.waitForURL(/recalls\?id=/);
  const recallId = new URL(page.url()).searchParams.get("id")!;
  await expectText(page, "Dispensing blocked");
  await expectText(page, "Imported notice");

  // The recalled lot's fifth to ninth patients acknowledge anonymously (the first four filed the
  // reports above).
  const anonymousClient = apiClient(apiBase);
  const patients = world.patients.get(world.lots.recalled.id)!;
  const actions = [1, 1, 2, 3, 1] as const;
  for (const [index, action] of actions.entries())
    await submitAcknowledgement(anonymousClient, patients[index + 4]!, recallId, action);
  await page.reload();
  await expectText(page, "5 anonymous proofs received");
  const counts = await page.locator("li", { hasText: "Stopped using it" }).first().innerText();
  assert.match(counts, /3/);
  assert.equal((await page.content()).includes("% of"), false);

  await page.goto(`${webBase}/console/regions`);
  await expectText(page, "suppressed");

  await page.goto(`${webBase}/console/investigations`);
  await expectText(page, "A threshold is not proof of causation");
  await page.getByRole("button", { name: "Read narrative" }).first().click();
  await page.getByRole("dialog").locator("blockquote").waitFor();
  const narrative = await page.getByRole("dialog").locator("blockquote").innerText();
  assert.ok(narrative.length > 10);
  await context.close();
  console.log(`  recall ${recallId} issued; decrypted narrative: "${narrative}"`);
  return recallId;
}

async function auditorJourney(browser: Browser) {
  announce("Auditor reads the journal");
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await signInAt(page, webBase, staffEmail("Reviewer"), PASSWORD);
  await page.goto(`${webBase}/console/audit`);
  await page.getByRole("cell", { name: "Recall issued" }).first().waitFor();
  await choose(page, "Filter by operation", "Recall issued");
  await page
    .getByRole("cell", { name: "Medicine dispensed" })
    .first()
    .waitFor({ state: "detached" });
  const rows = await page.locator("tbody tr").count();
  assert.ok(rows >= 2, "the seeded recall and the UI recall are both journalled");
  await context.close();
  console.log(`  ${rows} recall operations in the filtered journal`);
}

/** Every care screen to capture, by user; `prepare` opens a dialog or fills a form first. */
function careScreens(recallId: string): Screen[] {
  const operator = operatorEmail;
  const prescriber = staffEmail("Clinic");
  const regulator = staffEmail("Authority");
  const auditor = staffEmail("Reviewer");
  const openIssue = async (page: Page) => {
    await page.getByRole("button", { name: "Issue a recall" }).first().click();
  };
  return [
    { name: "overview-operator", email: operator, path: "/console/overview" },
    { name: "organizations", email: operator, path: "/console/organizations" },
    { name: "staff", email: operator, path: "/console/staff" },
    {
      name: "staff-invite",
      email: operator,
      path: "/console/staff",
      prepare: async (page) => {
        await page.getByRole("button", { name: "Invite staff" }).click();
        await page.getByLabel("Name").fill("Screen Check");
        await page.getByLabel("Email").fill(`check-${Date.now()}@lotus.test`);
        await choose(page, /^Organization/, /Northside/);
        await page.getByRole("button", { name: "Create invitation" }).click();
        await page.getByRole("img", { name: "Invitation link QR code" }).waitFor();
      },
    },
    { name: "integrations", email: operator, path: "/console/integrations" },
    { name: "audit", email: operator, path: "/console/audit" },
    { name: "overview-prescriber", email: prescriber, path: "/console/overview" },
    { name: "prescribe", email: prescriber, path: "/console/prescribe" },
    {
      name: "prescribe-handover",
      email: prescriber,
      path: "/console/prescribe",
      prepare: async (page) => {
        await choose(page, /^Product/, /Metrolene/);
        await page.getByLabel("Quantity").fill("60");
        await page.getByRole("button", { name: "Sign and issue permit" }).click();
        await expectText(page, "The permit secret is shown only this once");
      },
    },
    { name: "permits", email: prescriber, path: "/console/permits" },
    { name: "overview-regulator", email: regulator, path: "/console/overview" },
    { name: "recalls", email: regulator, path: "/console/recalls" },
    {
      name: "recalls-detail",
      email: regulator,
      path: `/console/recalls?id=${encodeURIComponent(recallId)}`,
    },
    { name: "recalls-issue", email: regulator, path: "/console/recalls", prepare: openIssue },
    {
      name: "recalls-confirm",
      email: regulator,
      path: "/console/recalls",
      prepare: async (page) => {
        await openIssue(page);
        await choose(page, /^Exact lot/, /TB23K119/);
        await page.getByRole("radio", { name: /^Class II May/ }).check();
        await page.getByLabel("Reason").fill("Reports of fainting after dosing.");
        await page.getByLabel("Patient instructions").fill("Stop taking this lot.");
        await page.getByRole("button", { name: "Review recall" }).click();
        await page.getByRole("dialog", { name: "Issue this recall?" }).waitFor();
      },
    },
    { name: "investigations", email: regulator, path: "/console/investigations" },
    {
      name: "investigations-report",
      email: regulator,
      path: "/console/investigations",
      prepare: async (page) => {
        await page.getByRole("button", { name: "Read narrative" }).first().click();
        await page.getByRole("dialog").locator("blockquote").waitFor();
      },
    },
    { name: "regions", email: regulator, path: "/console/regions" },
    { name: "imports", email: regulator, path: "/console/imports" },
    {
      name: "imports-notice",
      email: regulator,
      path: "/console/imports",
      prepare: async (page) => {
        await page.getByText("SAMPLE-0003").filter({ visible: true }).first().click();
        await page.getByRole("dialog").waitFor();
      },
    },
    {
      name: "imports-unresolved",
      email: regulator,
      path: "/console/imports",
      prepare: async (page) => {
        await page.getByRole("tab", { name: /Unresolved/ }).click();
      },
    },
    { name: "replay-not-sandbox", email: regulator, path: "/console/replay" },
    { name: "overview-auditor", email: auditor, path: "/console/overview" },
    { name: "integrations-auditor", email: auditor, path: "/console/integrations" },
    { name: "audit-auditor", email: auditor, path: "/console/audit" },
  ];
}

async function sandboxJourney(browser: Browser) {
  announce("Regulator replays a notice in the sandbox");
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await signInAt(page, webBase, staffEmail("Authority"), PASSWORD);
  await page.goto(`${webBase}/console/replay`);
  await expectText(page, "Sandbox data only");
  await choose(page, "Source notice", /SAMPLE-0002/);
  await page.getByRole("button", { name: "Replay exact lots" }).click();
  await expectText(page, "Product code vs exact lot");
  const summary = await page.getByText(/Lot-level scope left/).innerText();
  assert.match(summary, /left 5 dispense records/);
  await context.close();
  console.log(`  ${summary}`);
}

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
});
// The journeys run on the dev profile; the replay screen needs the sandbox profile, so the API
// is restarted on it for the last journey.
let api = await startApi("dev");
const web = await startWeb();
let problems: string[] = [];
try {
  announce("Seeding through the API");
  const world = await seedWorld(apiBase);
  await world.staff.Authority.command("recall", {
    lotId: world.lots.liquid.id,
    classification: 2,
    reason: "Out-of-specification assay at the 12-month stability point.",
    instructions: "Keep taking this medicine until your pharmacy can replace it.",
    fromSignal: false,
  });
  await fileReports(world);

  const invited = await operatorJourney(browser);
  await prescriberJourney(invited);
  const recallId = await regulatorJourney(browser, world);
  await auditorJourney(browser);

  announce("Screenshots");
  problems = await captureScreens(browser, webBase, PASSWORD, careScreens(recallId));

  await api.stop();
  api = await startApi("sandbox");
  await seedWorld(apiBase);
  await sandboxJourney(browser);
  problems.push(
    ...(await captureScreens(browser, webBase, PASSWORD, [
      {
        name: "replay",
        email: staffEmail("Authority"),
        path: "/console/replay",
        prepare: async (page) => {
          await choose(page, "Source notice", /SAMPLE-0002/);
          await page.getByRole("button", { name: "Replay exact lots" }).click();
          await expectText(page, "Product code vs exact lot");
        },
      },
    ])),
  );
} finally {
  await browser.close();
  await web.stop();
  await api.stop();
  await (globalThis as { curve_bn128?: { terminate(): Promise<void> } }).curve_bn128?.terminate();
}

if (problems.length) {
  console.error(`\nProblems:\n${[...new Set(problems)].join("\n")}`);
  process.exitCode = 1;
} else
  console.log(`\nJourney passed. Screenshots in ${screensDir}; no console errors or overflow.`);
