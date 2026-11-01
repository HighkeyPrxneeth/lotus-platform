import type { Browser, BrowserContext, Page } from "playwright";
import { PASSWORD, emailOf, type Client, type StaffKey } from "./api.ts";
import { countRequest, settle } from "./pace.ts";

export const log = (message: string) => console.log(`  ok  ${message}`);

export function collectProblems(page: Page, label: string, problems: string[]) {
  page.on("pageerror", (error) => problems.push(`${label}: page error: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    // A rejected command is an expected 4xx in the flow; the screen shows its message instead.
    if (/status of 4\d\d/.test(message.text())) return;
    problems.push(`${label}: console error: ${message.text()}`);
  });
}

export async function openContext(
  browser: Browser,
  base: string,
  options: { width?: number; theme?: "light" | "dark" } = {},
): Promise<BrowserContext> {
  const width = options.width ?? 1440;
  const context = await browser.newContext({
    baseURL: base,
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

/** Signs in through the real login form. */
export async function signIn(context: BrowserContext, key: StaffKey): Promise<Page> {
  await settle();
  const page = await context.newPage();
  await page.goto("/login?next=/console/overview");
  await page.getByLabel("Email").fill(emailOf(key));
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/console/overview");
  return page;
}

/** Client-side navigation, so one page visits every section without reloading the app. */
/** Signs in on a page of its own, for journeys that run without a seeded key list. */
export async function signInAt(page: Page, base: string, email: string, password: string) {
  await page.goto(`${base}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/console/**");
}

export async function goTo(page: Page, section: string) {
  await settle();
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
      const already = page.url().endsWith(`/console/${section}`) && (await heading.isVisible());
      if (already) return;
      const text = (await page.locator("body").innerText()).slice(0, 300);
      throw new Error(`${section} did not open at ${page.url()}: ${text}`, { cause: error });
    });
}

export async function choose(page: Page, label: string | RegExp, option: string | RegExp) {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option }).first().click();
}

export const fileUpload = (name: string, text: string) => ({
  name,
  mimeType: "text/plain",
  buffer: Buffer.from(text),
});

export async function toastSays(page: Page, text: string | RegExp) {
  await page.getByText(text).first().waitFor();
}

export async function pasteInto(page: Page, label: string, value: string) {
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
