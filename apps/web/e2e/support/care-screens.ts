import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { Browser, Page } from "playwright";
import { fileURLToPath } from "node:url";

export const screensDir = resolve(fileURLToPath(import.meta.url), "../../../test-results/care");

export interface Screen {
  name: string;
  email: string;
  path: string;
  /** Opens an overlay or reaches a state before the screenshot. */
  prepare?: (page: Page) => Promise<void>;
}

const WIDTHS = [1440, 390];
const THEMES = ["light", "dark"] as const;
// The API allows 300 requests a minute per client address. Seeding spends most of a window, and
// a full page load costs several requests, so screens wait it out and then navigate in-app.
const RATE_WINDOW_MS = 61_000;
const SETTLE_MS = 800;

const navigateInApp = (page: Page, path: string) =>
  page.evaluate((target) => {
    history.pushState(null, "", target);
    dispatchEvent(new PopStateEvent("popstate"));
  }, path);

/** Screenshots every screen at both widths and themes; reports console errors and overflow. */
export async function captureScreens(
  browser: Browser,
  base: string,
  password: string,
  screens: Screen[],
): Promise<string[]> {
  mkdirSync(screensDir, { recursive: true });
  const problems: string[] = [];
  await sleep(RATE_WINDOW_MS);
  for (const width of WIDTHS)
    for (const theme of THEMES) {
      for (const email of new Set(screens.map((screen) => screen.email))) {
        const context = await browser.newContext({
          viewport: { width, height: width > 600 ? 900 : 844 },
          deviceScaleFactor: width > 600 ? 1 : 2,
          reducedMotion: "reduce",
        });
        await context.addInitScript((value) => localStorage.setItem("lotus.theme", value), theme);
        const login = await context.request.post(`${base}/api/login`, {
          data: { email, password },
        });
        if (!login.ok()) throw new Error(`Sign-in failed for ${email}: ${login.status()}`);
        // One page per session: each open console holds a live ledger stream connection.
        const page = await context.newPage();
        let label = "";
        // False until a page is loaded, and after an overlay leaves one open.
        let fresh = false;
        page.on("console", (message) => {
          if (message.type() === "error") problems.push(`${label}: ${message.text()}`);
        });
        page.on("pageerror", (error) => problems.push(`${label}: ${error.message}`));
        for (const screen of screens.filter((s) => s.email === email)) {
          label = `${screen.name}-${width}-${theme}`;
          if (fresh && !screen.prepare) await navigateInApp(page, screen.path);
          else await page.goto(base + screen.path, { waitUntil: "load" });
          await page.waitForSelector("h1");
          await page.waitForTimeout(SETTLE_MS);
          await screen.prepare?.(page);
          fresh = !screen.prepare;
          await page.waitForTimeout(250);
          await page.screenshot({
            path: `${screensDir}/${label}.png`,
            fullPage: !screen.prepare,
          });
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          );
          if (overflow > 0) problems.push(`${label}: ${overflow}px horizontal scroll`);
        }
        await context.close();
      }
    }
  return problems;
}
