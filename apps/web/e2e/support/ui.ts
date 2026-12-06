// Browser helpers shared by the supply journey (supply-flow.ts and its support files) and the care
// journey: opening a signed-in page, moving between console sections, and filling in common
// controls. Pages come from Playwright, the library that drives a real Chromium browser here.
import type { Browser, BrowserContext, Page } from "playwright";
import { PASSWORD, emailOf, type Client, type StaffKey } from "./api.ts";
import { countRequest, waitForRateLimitRoom } from "./pace.ts";

export const log = (message: string) => console.log(`  ok  ${message}`);

/** Records the page's uncaught errors and console errors into `problems`, which fail the run. */
export function collectProblems(page: Page, label: string, problems: string[]) {
  page.on("pageerror", (error) => problems.push(`${label}: page error: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    // A rejected command is an expected 4xx in the flow; the screen shows its message instead.
    if (/status of 4\d\d/.test(message.text())) return;
    problems.push(`${label}: console error: ${message.text()}`);
  });
}

/**
 * A fresh browser context (its own cookies and storage, like a separate browser profile) at a
 * desktop or phone size, in the chosen theme, counting its API requests against the rate limit.
 */
export async function openContext(
  browser: Browser,
  baseUrl: string,
  options: { width?: number; theme?: "light" | "dark" } = {},
): Promise<BrowserContext> {
  const width = options.width ?? 1440;
  const context = await browser.newContext({
    baseURL: baseUrl,
    viewport: { width, height: width > 600 ? 900 : 844 },
    deviceScaleFactor: width > 600 ? 1 : 2,
    reducedMotion: "reduce",
    acceptDownloads: true,
  });
  context.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/")) countRequest();
  });
  await context.addInitScript(
    (value) => localStorage.setItem("lotus.theme", value),
    options.theme ?? "light",
  );
  return context;
}

/** Signs in through the real login form, as one of the seeded staff, in a new page. */
export async function signIn(context: BrowserContext, key: StaffKey): Promise<Page> {
  await waitForRateLimitRoom();
  const page = await context.newPage();
  await page.goto("/login?next=/console/overview");
  await page.getByLabel("Email").fill(emailOf(key));
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/console/overview");
  return page;
}

/**
 * Signs in on a page the caller already has, with any email and password, for journeys that do
 * not use the staff list in api.ts.
 */
export async function signInAt(page: Page, baseUrl: string, email: string, password: string) {
  await page.goto(`${baseUrl}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/console/**");
}

/**
 * Client-side navigation, so one page visits every section without reloading the app. It pushes
 * the new address and fires `popstate`, which the app's router listens for, then waits for the
 * page heading to change.
 */
export async function goTo(page: Page, section: string) {
  await waitForRateLimitRoom();
  const heading = page.locator("main h1").first();
  const before = await heading.textContent();
  await page.evaluate((path) => {
    history.pushState({}, "", path);
    dispatchEvent(new PopStateEvent("popstate"));
  }, `/console/${section}`);
  await page
    .waitForFunction(
      (previous) => document.querySelector("main h1")?.textContent !== previous,
      before,
      { timeout: 10_000 },
    )
    .catch(async (error) => {
      // Already on that section, so the heading had no reason to change.
      const already = page.url().endsWith(`/console/${section}`) && (await heading.isVisible());
      if (already) return;
      const text = (await page.locator("body").innerText()).slice(0, 300);
      throw new Error(`${section} did not open at ${page.url()}: ${text}`, { cause: error });
    });
}

/** Picks an option from a labeled dropdown. */
export async function choose(page: Page, label: string | RegExp, option: string | RegExp) {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option }).first().click();
}

/** A small text file for a file input, built in memory. */
export const fileUpload = (name: string, text: string) => ({
  name,
  mimeType: "text/plain",
  buffer: Buffer.from(text),
});

/** Waits for a confirmation message (toast) with this text. */
export async function toastSays(page: Page, text: string | RegExp) {
  await page.getByText(text).first().waitFor();
}

/** Types a code into a labeled field and presses its "Use code" button, as a scanner stand-in. */
export async function pasteCode(page: Page, label: string, value: string) {
  await page.getByLabel(label).fill(value);
  await page.getByRole("button", { name: "Use code" }).click();
}

/** The caller's own stock record for a lot, read from the ledger rather than the screen. */
export async function stockFor(client: Client, lotId: string) {
  const { stocks, user } = await client.workspace();
  return stocks.find(
    (stock: { lotId: string; orgId: string }) =>
      stock.lotId === lotId && stock.orgId === user.orgId,
  );
}
