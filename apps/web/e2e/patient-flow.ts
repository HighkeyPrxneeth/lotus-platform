/**
 * End-to-end patient journey against the real API and proving artifacts:
 *
 *   npm run e2e:patient -w apps/web
 *
 * Starts the API (port 8803) on a throwaway data directory and Vite (port 5183), seeds them through
 * the API, then drives the patient UI: onboard, import a permit, show a code, import the receipt,
 * see the recall, acknowledge with a Groth16 proof, and confirm a repeat is refused. Guardians and
 * a recovery then run in separate browser contexts. Every screen is captured at 390 and 1440 wide,
 * light and dark, under test-results/patient-flow, and the run fails on console errors or overflow.
 *
 * LOTUS_E2E_API_PORT and LOTUS_E2E_WEB_PORT move the ports; CHROMIUM_PATH picks the browser.
 *
 * Words used below: Playwright drives a real Chromium browser; a context is a separate browser
 * profile. The patient's phone answers a recall with a Groth16 zero-knowledge proof, which shows
 * one of the lot's fills is theirs without saying which, and its nullifier (a one-time tag) lets
 * the ledger refuse a second answer. A lot accepts proofs only once it holds enough fills (the
 * anonymity floor). Guardians each hold one of three shares of the patient's secret; any two
 * recover it.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { newPermit } from "@lotus/zk";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { seedNetwork, stockLot, type Network } from "./support/seed.ts";

const webDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const rootDir = resolve(webDir, "../..");
const apiPort = Number(process.env.LOTUS_E2E_API_PORT ?? 8803);
const webPort = Number(process.env.LOTUS_E2E_WEB_PORT ?? 5183);
const api = `http://127.0.0.1:${apiPort}`;
const web = `http://127.0.0.1:${webPort}`;
const outDir = join(webDir, "test-results/patient-flow");
const dataDir = join(webDir, "test-results/patient-flow-data");

const PATIENT_PASSPHRASE = "quiet river morning lantern";
const RECOVERED_PASSPHRASE = "another calm evening walk";
const GUARDIAN_PASSPHRASE = "steady oak table window";

const children: ChildProcess[] = [];
const problems: string[] = [];

/** Starts a server in its own process group (detached), so `stopAll` also stops its children. */
function startServer(command: string, args: string[], cwd: string, env: Record<string, string>) {
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: "ignore",
    detached: true,
  });
  children.push(child);
}

function stopAll() {
  for (const child of children)
    try {
      // A negative PID signals the whole process group.
      if (child.pid) process.kill(-child.pid);
    } catch {
      // Already gone.
    }
}

/** Polls a URL every half second, for up to a minute, until it answers without a 5xx. */
async function waitForServer(url: string) {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      if ((await fetch(url)).status < 500) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((done) => setTimeout(done, 500));
  }
  throw new Error(`${url} did not come up.`);
}

const announce = (label: string) => console.log(`- ${label}`);

/**
 * Captures one screen at both widths and themes (or only phone and light when `quick`), then
 * checks for sideways scrolling at 360px and returns to the phone size in the light theme.
 */
async function capture(page: Page, name: string, { quick = false } = {}) {
  const shots = quick
    ? [[390, "light"] as const]
    : ([
        [390, "light"],
        [390, "dark"],
        [1440, "light"],
        [1440, "dark"],
      ] as const);
  await page.waitForTimeout(120);
  await page.evaluate(() => window.scrollTo(0, 0));
  for (const [width, theme] of shots) {
    await page.setViewportSize({ width, height: width > 600 ? 900 : 844 });
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, theme);
    await page.waitForTimeout(60);
    await page.screenshot({
      path: join(outDir, `${name}-${width}-${theme}.png`),
      fullPage: width < 600,
      animations: "disabled",
    });
  }
  if (!quick) {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.waitForTimeout(60);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    if (overflow > 0) problems.push(`${name}: ${overflow}px horizontal scroll at 360px`);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => {
      document.documentElement.dataset.theme = "light";
    });
  }
}

/** Refused requests are logged by the browser as errors. These ones are part of the journey. */
const EXPECTED_ERRORS = [/status of 409/, /ERR_FAILED/, /ERR_INTERNET_DISCONNECTED/];

function watchForErrors(page: Page, label: string) {
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    if (EXPECTED_ERRORS.some((pattern) => pattern.test(message.text()))) return;
    problems.push(`${label}: console error: ${message.text()}`);
  });
  page.on("pageerror", (error) => problems.push(`${label}: page error: ${error.message}`));
}

/** A new phone-sized browser profile that may use the clipboard, with its errors watched. */
async function openPhone(
  browser: Browser,
  label: string,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
    acceptDownloads: true,
  });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: web });
  await context.addInitScript(() => localStorage.setItem("lotus.theme", "light"));
  const page = await context.newPage();
  watchForErrors(page, label);
  return { context, page };
}

const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
/** A tab in the patient app's bottom navigation. */
const navTab = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Patient" }).getByRole("link", { name });
/** Types text into a labeled field and presses Enter, as pasting a scanned code would. */
const pasteAndPressEnter = async (page: Page, label: string | RegExp, value: string) => {
  const field = page.getByLabel(label);
  await field.fill(value);
  await field.press("Enter");
};

async function onboard(page: Page) {
  await page.goto(`${web}/patient`);
  await page.getByText("Your records stay on this device").waitFor();
  await capture(page, "01-onboarding-1");
  await button(page, "Continue").click();
  await page.getByText("Recalls are checked privately").waitFor();
  await capture(page, "02-onboarding-2");
  await button(page, "Continue").click();
  await page.getByText("You can respond without being known").waitFor();
  await capture(page, "03-onboarding-3");
  await button(page, "Create my vault").click();
  await page.getByRole("heading", { name: "Create your vault" }).waitFor();
  await page.getByLabel("Passphrase", { exact: true }).fill("short");
  await button(page, "Create vault").click();
  await page.getByText("Use at least 12 characters.").waitFor();
  await page.getByLabel("Passphrase", { exact: true }).fill(PATIENT_PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PATIENT_PASSPHRASE);
  await capture(page, "04-create-vault");
  await button(page, "Create vault").click();
  await page.getByText("You're not affected by any recall").waitFor();
  await capture(page, "05-home-empty");
}

async function emptyScreens(page: Page) {
  await navTab(page, "Medicines").click();
  await page.getByText("No medicines recorded yet").waitFor();
  await capture(page, "06-medicines-empty");
  await navTab(page, "Code").click();
  await page.getByText("Add a prescription first").waitFor();
  await capture(page, "07-code-empty");
  await navTab(page, "Alerts").click();
  await page.getByText("No recalls affect you").waitFor();
  await capture(page, "08-alerts-empty");
}

async function lockAndUnlock(page: Page) {
  await navTab(page, "Settings").click();
  await page.getByRole("heading", { name: "Settings" }).waitFor();
  await capture(page, "09-settings");
  await button(page, "Lock").first().click();
  await page.getByRole("heading", { name: "Welcome back" }).waitFor();
  await page.getByLabel("Passphrase", { exact: true }).fill("not the passphrase");
  await button(page, "Unlock").click();
  await page.getByText("That passphrase doesn't unlock this vault.").waitFor();
  await capture(page, "10-unlock-error");
  await page.getByLabel("Passphrase", { exact: true }).fill(PATIENT_PASSPHRASE);
  await button(page, "Unlock").click();
  await page.getByRole("heading", { name: "Settings" }).waitFor();
}

async function importPermit(page: Page, permitText: string) {
  await navTab(page, "Medicines").click();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByText("Add a prescription or receipt").waitFor();
  await capture(page, "11-import-sheet");
  await pasteAndPressEnter(page, "Paste the code", "not a credential");
  await page.getByText("This isn't a LOTUS prescription or pharmacy receipt.").waitFor();
  await pasteAndPressEnter(page, "Paste the code", permitText);
  await page.getByText("Prescription added").waitFor();
  await page.getByText("Add a prescription or receipt").waitFor({ state: "hidden" });
  await capture(page, "12-medicines-permit");
}

/** Shows a fresh code in the UI and reads it the way a pharmacy's scanner would. */
async function readCode(page: Page): Promise<Record<string, string>> {
  await navTab(page, "Code").click();
  const start = button(page, "Show my code");
  if (await start.isVisible()) await start.click();
  else await button(page, "New code").click();
  await page.getByRole("timer").waitFor();
  await page.getByText("Can't scan? Show as text").click();
  const text = await page.getByLabel("Code as text").inputValue();
  return JSON.parse(text) as Record<string, string>;
}

/** The pharmacy dispenses 10 units against a shown code, through the API; returns the receipt. */
async function dispense(network: Network, lotId: string, code: Record<string, string>) {
  const result = await network.pharmacy.command("dispense", {
    lotId,
    permitId: code.permitId,
    permitSecret: code.permitSecret,
    commitment: code.commitment,
    quantity: "10",
  });
  assert.equal(result.status, 200, `dispense failed: ${JSON.stringify(result)}`);
  return result.result.receipt as Record<string, unknown>;
}

async function importReceipt(page: Page, receipt: Record<string, unknown>) {
  await navTab(page, "Medicines").click();
  await page.getByTestId("medicine").first().waitFor();
  await capture(page, "15-medicines-unverified");
  await button(page, "Add receipt").click();
  await pasteAndPressEnter(
    page,
    "Paste the code",
    JSON.stringify({ ...receipt, quantity: "9999" }),
  );
  await page.getByText("failed its signature check").waitFor();
  await capture(page, "16-receipt-tampered");
  await pasteAndPressEnter(page, "Paste the code", JSON.stringify(receipt));
  await page.getByText("Receipt verified and added").waitFor();
  await page.getByText("Receipt verified", { exact: true }).waitFor();
  await capture(page, "17-medicines-verified");
}

async function arrangeGuardians(page: Page) {
  await navTab(page, "Settings").click();
  await page.getByRole("link", { name: /Encrypted backup/ }).click();
  await page.getByRole("heading", { name: "Encrypted backup" }).waitFor();
  await capture(page, "18-backup-needs-guardians");
  await page.getByRole("link", { name: "Guardians" }).click();
  await page.getByRole("heading", { name: "Guardians" }).waitFor();
  await capture(page, "19-guardians-empty");
  await button(page, "Create 3 shares").click();
  await page.getByTestId("guardian").nth(2).waitFor();
  const names = ["Asha", "Ravi", "Meera"];
  const links: string[] = [];
  for (const [position, name] of names.entries()) {
    const input = page.getByLabel(`Guardian ${position + 1}`);
    await input.fill(name);
    await input.blur();
    await page
      .getByTestId("guardian")
      .nth(position)
      .getByRole("button", { name: "Hand over" })
      .click();
    await page.getByText(`Share for ${name}`).waitFor();
    if (position === 0) await capture(page, "20-guardian-handover");
    await button(page, "Copy link").click();
    await page.getByRole("button", { name: "Copied" }).waitFor();
    links.push(await page.evaluate(() => navigator.clipboard.readText()));
    await button(page, "Mark as handed over").click();
    await page.getByText(`Share for ${name}`).waitFor({ state: "hidden" });
  }
  await capture(page, "21-guardians-list");
  return links;
}

async function saveBackup(page: Page) {
  await navTab(page, "Settings").click();
  await page.getByRole("link", { name: /Encrypted backup/ }).click();
  const downloading = page.waitForEvent("download");
  await button(page, "Download backup").click();
  const download = await downloading;
  const path = join(outDir, "backup.json");
  await download.saveAs(path);
  await page.getByTestId("backup-status").getByText("is up to date").waitFor();
  await capture(page, "22-backup-current");
  return path;
}

/**
 * The regulator recalls the lot; the patient sees the alert, answers it anonymously with a proof,
 * and a repeat of the same proof is refused. Returns the recall.
 */
async function respond(page: Page, network: Network, lotId: string) {
  const recall = await network.regulator.command("recall", {
    lotId,
    classification: 1,
    reason: "Particulate matter found in retained samples from this lot.",
    instructions: "Contact your pharmacy today. They will arrange a replacement.",
  });
  assert.equal(recall.status, 200);
  await navTab(page, "Home").click();
  await button(page, "Check now").click();
  await page.getByText("Action needed: 1 medicine recalled").waitFor();
  await capture(page, "24-home-action");

  await navTab(page, "Alerts").click();
  const card = page.getByTestId("recall");
  await card.waitFor();
  assert.equal(await card.count(), 1, "only the recalled lot raises an alert");
  await capture(page, "25-alert");
  await page.getByLabel("I returned it to the pharmacy").check();
  const submission = page.waitForRequest((request) => request.url().endsWith("/api/anonymous/ack"));
  await button(page, "Send anonymously").click();
  await page.getByText("Generating proof on this device…").waitFor();
  await capture(page, "26-alert-proving", { quick: true });
  const sent = await submission;
  await page.getByText("Response recorded").waitFor({ timeout: 120_000 });
  await capture(page, "27-alert-responded");
  assert.equal((await sent.allHeaders()).cookie, undefined, "the relay call must carry no cookie");

  const workspace = await network.regulator.call("/workspace");
  assert.equal(workspace.recalls[0].acks, 1, "the ledger recorded one acknowledgement");
  assert.equal(workspace.recalls[0].actions[2], 1, "the ledger recorded the chosen action");

  // Once answered, the UI stops offering the action; the ledger must refuse a repeat of the
  // same proof too.
  assert.equal(await button(page, "Send anonymously").count(), 0);
  const repeat = await fetch(`${api}/api/anonymous/ack`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...sent.postDataJSON(), requestId: crypto.randomUUID() }),
  });
  const refused = (await repeat.json()) as { error: { code: string } };
  assert.equal(repeat.status, 409);
  assert.equal(refused.error.code, "ALREADY_SUBMITTED");

  // A recall is public, so its notice shows while the vault is locked and reveals nothing.
  await navTab(page, "Settings").click();
  await button(page, "Lock").first().click();
  await page.getByTestId("public-notices").getByText("Class I: serious risk").waitFor();
  await capture(page, "27b-locked-notices");
  await page.getByLabel("Passphrase", { exact: true }).fill(PATIENT_PASSPHRASE);
  await button(page, "Unlock").click();
  await navTab(page, "Alerts").click();
  assert.equal(
    await page.getByTestId("public-notices").count(),
    0,
    "a recall that matched this vault shows as an alert, not as a public notice",
  );
  return recall.result.recall as { id: string };
}

async function reportSideEffect(page: Page, network: Network) {
  await button(page, "Report a side effect").first().click();
  await page.getByText("What you type could identify you").waitFor();
  await capture(page, "28-report-sheet");
  await page.getByLabel("Serious", { exact: true }).check();
  await page.getByLabel("What happened").fill("A rash on my arms two days after starting.");
  await button(page, "Encrypt and send").click();
  await page.getByRole("dialog").getByText("Report recorded").waitFor({ timeout: 120_000 });
  await capture(page, "29-report-sent");
  await page.keyboard.press("Escape");
  const workspace = await network.regulator.call("/workspace");
  assert.equal(workspace.reports.length, 1, "the ledger recorded one report");
  const report = await network.regulator.call(`/reports/${workspace.reports[0].id}`);
  assert.equal(report.text, "A rash on my arms two days after starting.");
  assert.equal(report.report.severity, 3);
}

async function offlineHome(page: Page) {
  await navTab(page, "Home").click();
  await page.route("**/api/public/feed", (route) => route.abort());
  await button(page, "Check now").click();
  await page.getByText(/Couldn't check: showing results from/).waitFor({ timeout: 30_000 });
  await capture(page, "30-home-offline");
  await page.unroute("**/api/public/feed");
  await button(page, "Check now").click();
  await page.getByText(/Couldn't check/).waitFor({ state: "hidden" });
}

/**
 * A guardian opens the share link in their own browser, keeps the share under a passphrase, then
 * releases it for recovery. Returns the share as text. The first guardian's screens are captured.
 */
async function guardianAccepts(browser: Browser, link: string, label: string, first: boolean) {
  const { context, page } = await openPhone(browser, label);
  if (first) {
    await page.goto(`${web}/guardian`);
    await page.getByText("You aren't holding a share").waitFor();
    await capture(page, "33-guardian-empty");
    await page
      .getByRole("navigation", { name: "Guardian" })
      .getByRole("link", { name: "Accept" })
      .click();
    await page.getByRole("heading", { name: "Accept a share" }).waitFor();
    await capture(page, "34-guardian-accept");
  }
  await page.goto(link);
  await page.getByText("Share received").waitFor();
  assert.ok(!page.url().includes("share="), "the share leaves the address bar");
  await page.getByLabel("Your guardian passphrase").fill(GUARDIAN_PASSPHRASE);
  if (first) await capture(page, "35-guardian-accept-confirm");
  await button(page, "Encrypt and keep").click();
  await page.getByText("One share, safely held").waitFor();
  if (first) await capture(page, "36-guardian-holding");
  await button(page, "Lock").click();
  await page.getByText("Unlock it to view.").waitFor();
  if (first) await capture(page, "37-guardian-locked");
  await page.getByLabel("Your guardian passphrase").fill(GUARDIAN_PASSPHRASE);
  await button(page, "Unlock").click();
  await page.getByText("I've confirmed it's really them").click();
  await button(page, "Show share").click();
  await page.getByTestId("release").waitFor();
  if (first) await capture(page, "38-guardian-release");
  await page.getByText("Can't scan? Show as text").click();
  const share = await page.getByLabel("Share as text").inputValue();
  await context.close();
  return share;
}

/** Recovers the vault in a fresh browser from two shares and the backup file. */
async function recover(browser: Browser, shares: string[], backupPath: string, lotBId: string) {
  const { context, page } = await openPhone(browser, "recovery");
  await page.goto(`${web}/patient/recovery`);
  await page.getByRole("heading", { name: "Recover your vault" }).waitFor();
  await page
    .getByText("Your records stay on this device")
    .waitFor({ state: "detached" })
    .catch(() => undefined);
  await capture(page, "39-recovery");
  await pasteAndPressEnter(page, "Paste the share 1", shares[0]!);
  await page.getByTestId("share-accepted").waitFor();
  // The same share twice on purpose: recovery must refuse it.
  await pasteAndPressEnter(page, "Paste the share 2", shares[0]!);
  await page.getByTestId("share-accepted").nth(1).waitFor();
  await page.getByLabel("Backup file").setInputFiles(backupPath);
  await page.getByTestId("backup-chosen").waitFor();
  await page.getByLabel("New passphrase").fill(RECOVERED_PASSPHRASE);
  await button(page, "Restore my vault").click();
  await page.getByText("Both shares are the same.").waitFor();
  await capture(page, "40-recovery-same-share");
  await page.getByRole("button", { name: "Remove" }).nth(1).click();
  await pasteAndPressEnter(page, "Paste the share 2", shares[1]!);
  await page.getByTestId("share-accepted").nth(1).waitFor();
  await button(page, "Restore my vault").click();
  await page.getByText("Your vault is back").waitFor();
  await capture(page, "41-recovery-done");
  await button(page, "Open my vault").click();
  await page.getByText("Action needed: 1 medicine recalled").waitFor();

  // Fills made after the backup come back from the secret alone.
  await navTab(page, "Medicines").click();
  await page.getByText(`Lot ${lotBId}`).waitFor();
  await capture(page, "42-recovered-medicines");

  // The backup predates the acknowledgement. The nullifier still stops a second one.
  await navTab(page, "Alerts").click();
  await page.getByLabel("I stopped using it").check();
  await button(page, "Send anonymously").click();
  await page.getByText("Already recorded").waitFor({ timeout: 120_000 });
  await capture(page, "43-recovered-already-recorded");
  await context.close();
}

/**
 * Other patients' fills, so the lot reaches the anonymity floor with ours. Their commitments are
 * made-up numbers: nobody will ever prove membership with them.
 */
async function strangersFill(network: Network, lot: { id: string; code: string }) {
  const stranger = newPermit();
  const strangerPermit = await network.prescriber.command("issuePermit", {
    code: lot.code,
    namespace: "NDC",
    quantity: "30",
    expiry: Math.floor(Date.now() / 1000) + 30 * 86_400,
    holderCommit: stranger.holderCommit,
  });
  for (let fill = 0; fill < 4; fill++)
    await network.pharmacy.command("dispense", {
      lotId: lot.id,
      permitId: strangerPermit.result.permit.id,
      permitSecret: stranger.permitSecret,
      commitment: `123456789012345678${fill}`,
      quantity: "5",
    });
}

/** Issues the patient's prescription and returns it as the text the app imports. */
async function patientPermitText(network: Network, lot: { code: string }) {
  const credential = newPermit();
  const issued = await network.prescriber.command("issuePermit", {
    code: lot.code,
    namespace: "NDC",
    quantity: "60",
    expiry: Math.floor(Date.now() / 1000) + 30 * 86_400,
    holderCommit: credential.holderCommit,
  });
  assert.equal(issued.status, 200);
  return JSON.stringify({
    ...issued.result.permit,
    permitSecret: credential.permitSecret,
    network: network.name,
    v: 2,
  });
}

/** The privacy page, then the backup screen, which now says the backup is missing records. */
async function privacyPageAndStaleBackup(page: Page) {
  await page
    .getByRole("link", { name: /Settings/ })
    .first()
    .click();
  await page.getByRole("link", { name: "How your privacy works" }).click();
  await page.getByRole("heading", { name: "How your privacy works" }).waitFor();
  await capture(page, "31-about");
  await page.getByRole("link", { name: "Back" }).click();
  await page.getByRole("link", { name: /Encrypted backup/ }).click();
  await page.getByTestId("backup-status").getByText("missing recent records").waitFor();
  await capture(page, "32-backup-behind");
}

async function journey(browser: Browser, network: Network) {
  const lotA = await stockLot(network, "A24117");
  const lotB = await stockLot(network, "B24118");
  await strangersFill(network, lotA);
  const permitText = await patientPermitText(network, lotA);

  const { page } = await openPhone(browser, "patient");
  announce("Onboard and create the vault");
  await onboard(page);
  await emptyScreens(page);
  await lockAndUnlock(page);

  announce("Import the prescription");
  await importPermit(page, permitText);

  announce("Show a code; the pharmacy dispenses against it through the API");
  await navTab(page, "Code").click();
  await button(page, "Show my code").waitFor();
  await capture(page, "13-code-ready");
  const firstCode = await readCode(page);
  assert.equal(firstCode.index, undefined, "a code must not reveal the patient's index");
  await capture(page, "14-code-shown");
  const receipt = await dispense(network, lotA.id, firstCode);
  await page.getByTestId("code-recorded").waitFor({ timeout: 20_000 });
  await capture(page, "14b-code-recorded");

  announce("Import the signed receipt, after a tampered copy is refused");
  await importReceipt(page, receipt);

  announce("Set up guardians and take a backup");
  const links = await arrangeGuardians(page);
  const backupPath = await saveBackup(page);

  announce("Fill lot B after the backup, so the backup is stale");
  const secondCode = await readCode(page);
  await dispense(network, lotB.id, secondCode);
  await page.getByTestId("code-recorded").waitFor({ timeout: 20_000 });
  await navTab(page, "Home").click();
  await page.getByText("You're not affected by any recall").waitFor();
  await capture(page, "23-home-safe");

  announce("Recall lot A, see the alert, acknowledge with a real proof");
  await respond(page, network, lotA.id);

  announce("Report a side effect with an encrypted narrative and a real proof");
  await reportSideEffect(page, network);

  announce("Lose the connection, then recover it");
  await offlineHome(page);
  await privacyPageAndStaleBackup(page);

  announce("Two guardians accept and release their shares, in their own browsers");
  const firstShare = await guardianAccepts(browser, links[0]!, "guardian-1", true);
  const secondShare = await guardianAccepts(browser, links[2]!, "guardian-3", false);

  announce("Recover in a fresh browser from two shares and the stale backup");
  await recover(browser, [firstShare, secondShare], backupPath, lotB.lotNumber);
}

rmSync(dataDir, { recursive: true, force: true });
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
mkdirSync(dataDir, { recursive: true });
process.on("exit", stopAll);

startServer("node", ["apps/api/src/main.ts", "dev"], rootDir, {
  PORT: String(apiPort),
  LOTUS_DATA_DIR: dataDir,
});
startServer(
  "npx",
  ["vite", "--host", "127.0.0.1", "--port", String(webPort), "--strictPort"],
  webDir,
  {
    LOTUS_API_ORIGIN: api,
  },
);

let browser: Browser | undefined;
try {
  await waitForServer(`${api}/api/session`);
  await waitForServer(web);
  announce("Seed the network through the API");
  const network = await seedNetwork(api);
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  await journey(browser, network);
  if (problems.length) throw new Error(problems.join("\n"));
  console.log(`Patient flow passed. Screens are in ${outDir}.`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
  for (const [index, page] of (browser?.contexts() ?? []).flatMap((c) => c.pages()).entries())
    await page.screenshot({ path: join(outDir, `failure-${index}.png`), fullPage: true });
} finally {
  await browser?.close();
  stopAll();
}
