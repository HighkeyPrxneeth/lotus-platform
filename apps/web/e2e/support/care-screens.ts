// Screenshots for the care journey: every listed screen for each signed-in user, at desktop (1440)
// and phone (390) widths in light and dark, into test-results/care. Console errors and horizontal
// scrolling come back as problems.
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
/** Time for a screen's data to load and its layout to settle before the screenshot. */
const RENDER_WAIT_MS = 800;

/** Changes the address without a reload; the app's router follows the `popstate` event. */
const navigateInApp = (page: Page, path: string) =>
  page.evaluate((target) => {
    history.pushState(null, "", target);
    dispatchEvent(new PopStateEvent("popstate"));
  }, path);

/** Screenshots every screen at both widths and themes; reports console errors and overflow. */
export async function captureScreens(
  browser: Browser,
  baseUrl: string,
  password: string,
  screens: Screen[],
): Promise<string[]> {
  mkdirSync(screensDir, { recursive: true });
  const problems: string[] = [];
  await sleep(RATE_WINDOW_MS);
  for (const width of WIDTHS)
    for (const theme of THEMES) {
      for (const email of new Set(screens.map((screen) => screen.email))) {
        const userScreens = screens.filter((screen) => screen.email === email);
        await captureUserScreens(
          browser,
          baseUrl,
          { email, password },
          width,
          theme,
          userScreens,
          problems,
        );
      }
    }
  return problems;
}

/** One user's screens at one width and theme, all in a single signed-in page. */
async function captureUserScreens(
  browser: Browser,
  baseUrl: string,
  credentials: { email: string; password: string },
  width: number,
  theme: (typeof THEMES)[number],
  userScreens: Screen[],
  problems: string[],
) {
  const context = await browser.newContext({
    viewport: { width, height: width > 600 ? 900 : 844 },
    deviceScaleFactor: width > 600 ? 1 : 2,
    reducedMotion: "reduce",
  });
  await context.addInitScript((value) => localStorage.setItem("lotus.theme", value), theme);
  // Signing in through the API sets the session cookie for every page in this context.
  const login = await context.request.post(`${baseUrl}/api/login`, { data: credentials });
  if (!login.ok()) throw new Error(`Sign-in failed for ${credentials.email}: ${login.status()}`);
  // One page per session: each open console holds a live ledger stream connection.
  const page = await context.newPage();
  // The listeners below report against whichever screen is current.
  let label = "";
  // Whether the page shows a loaded screen with no overlay open, so the next screen can be
  // reached in-app. False until a page is loaded, and after an overlay leaves one open.
  let canNavigateInApp = false;
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(`${label}: ${message.text()}`);
  });
  page.on("pageerror", (error) => problems.push(`${label}: ${error.message}`));
  for (const screen of userScreens) {
    label = `${screen.name}-${width}-${theme}`;
    if (canNavigateInApp && !screen.prepare) await navigateInApp(page, screen.path);
    else await page.goto(baseUrl + screen.path, { waitUntil: "load" });
    await page.waitForSelector("h1");
    await page.waitForTimeout(RENDER_WAIT_MS);
    await screen.prepare?.(page);
    canNavigateInApp = !screen.prepare;
    await page.waitForTimeout(250);
    // A prepared screen shows an overlay, which only the visible part captures well.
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
