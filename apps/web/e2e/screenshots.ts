/**
 * Visual review: screenshots key screens at desktop and phone widths in both themes, and fails on
 * console errors or horizontal scrolling at 360px.
 *
 *   node apps/web/e2e/screenshots.ts [baseUrl] [outDir]
 *
 * Expects a running web app (default http://127.0.0.1:5173) backed by an API with staff account
 * pharmacy@lotus.test (see apps/web/README.md, "Visual review").
 */
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { chromium, type BrowserContext, type Page } from "playwright";

const baseUrl = process.argv[2] ?? "http://127.0.0.1:5173";
const outDir = resolve(process.argv[3] ?? "apps/web/test-results/screens");
const staff = {
  email: process.env.LOTUS_STAFF_EMAIL ?? "pharmacy@lotus.test",
  password: process.env.LOTUS_STAFF_PASSWORD ?? "correct horse battery staple",
};

interface Target {
  name: string;
  path: string;
  staff?: boolean;
  fullPage?: boolean;
  /** Opens an overlay before the screenshot. */
  open?: (page: Page) => Promise<void>;
}

const targets: Target[] = [
  { name: "landing", path: "/", fullPage: true },
  { name: "login", path: "/login" },
  { name: "verify", path: "/verify?code=0093-3109&lot=A24117&namespace=NDC", fullPage: true },
  { name: "verify-not-found", path: "/verify?code=0000-0000&lot=NOPE" },
  { name: "console", path: "/console/overview", staff: true, fullPage: true },
  { name: "console-section", path: "/console/counter", staff: true },
  {
    name: "console-palette",
    path: "/console/overview",
    staff: true,
    open: (page) => page.keyboard.press("Control+K"),
  },
  {
    name: "console-activity",
    path: "/console/overview",
    staff: true,
    open: (page) => page.getByRole("button", { name: /ledger/i }).click(),
  },
  { name: "patient", path: "/patient" },
  { name: "design", path: "/design", fullPage: true },
];
const widths = [1440, 390];
const themes = ["light", "dark"] as const;

mkdirSync(outDir, { recursive: true });
// CHROMIUM_PATH lets the review run on a system browser when Playwright's own is not installed.
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const problems: string[] = [];

/** A browser profile at this size and theme, signed in as the staff account when asked. */
async function newContext(
  width: number,
  theme: string,
  signedIn: boolean,
): Promise<BrowserContext> {
  const context = await browser.newContext({
    viewport: { width, height: width > 600 ? 900 : 844 },
    deviceScaleFactor: width > 600 ? 1 : 2,
    reducedMotion: "reduce",
  });
  await context.addInitScript((value) => localStorage.setItem("lotus.theme", value), theme);
  if (signedIn) {
    const response = await context.request.post(`${baseUrl}/api/login`, { data: staff });
    if (!response.ok())
      throw new Error(`Staff sign-in failed: ${response.status()} ${await response.text()}`);
  }
  return context;
}

/** Records the page's uncaught errors and console errors into `problems`. */
function watch(page: Page, label: string) {
  page.on("console", (message) => {
    // A missing optional ledger route is expected when the API doesn't provide it.
    if (message.type() === "error" && !/\/api\/ledger\/status/.test(message.location().url ?? ""))
      problems.push(`${label}: console error: ${message.text()}`);
  });
  page.on("pageerror", (error) => problems.push(`${label}: page error: ${error.message}`));
}

// One context per width, theme and signed-in state; each target gets a page of its own.
for (const width of widths)
  for (const theme of themes)
    for (const signedIn of [false, true]) {
      const targetsForSession = targets.filter((target) => Boolean(target.staff) === signedIn);
      if (!targetsForSession.length) continue;
      const context = await newContext(width, theme, signedIn);
      for (const target of targetsForSession) {
        const page = await context.newPage();
        const label = `${target.name}-${width}-${theme}`;
        watch(page, label);
        await page.goto(baseUrl + target.path, { waitUntil: "networkidle" });
        await target.open?.(page);
        await page.waitForTimeout(400);
        await page.screenshot({
          path: `${outDir}/${label}.png`,
          fullPage: target.fullPage ?? false,
        });
        await page.close();
      }
      await context.close();
    }

// Horizontal scroll check at the narrowest supported width.
for (const signedIn of [false, true]) {
  const context = await newContext(360, "light", signedIn);
  for (const target of targets.filter((candidate) => Boolean(candidate.staff) === signedIn)) {
    const page = await context.newPage();
    watch(page, `${target.name}-360`);
    await page.goto(baseUrl + target.path, { waitUntil: "networkidle" });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    if (overflow > 0) problems.push(`${target.name}: ${overflow}px horizontal scroll at 360px`);
    await page.close();
  }
  await context.close();
}

await browser.close();
if (problems.length) {
  console.error(problems.join("\n"));
  process.exitCode = 1;
} else console.log(`Screenshots written to ${outDir}; no console errors or overflow.`);
