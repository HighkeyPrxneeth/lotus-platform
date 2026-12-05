// The colors the browser and the phone use before the app's CSS loads (the address bar tint in
// index.html, the splash screen from the web app manifest) must match the page background in
// tokens.css, or the screen flashes a different color while the app starts.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import indexHtml from "../../index.html?raw";
import manifest from "../../public/manifest.webmanifest?raw";

// Read from disk: the test setup turns CSS imports (even ?raw ones) into empty strings.
const tokens = readFileSync(join(dirname(expect.getState().testPath!), "tokens.css"), "utf8");

/** The first `--bg` value after a selector in tokens.css. */
function backgroundAfter(selector: string): string {
  const block = tokens.slice(tokens.indexOf(selector));
  return block.match(/--bg:\s*(#[0-9a-f]{6})/i)![1]!.toLowerCase();
}

/** The theme-color meta tag's color for one color scheme. */
function themeColorMeta(scheme: "light" | "dark"): string | undefined {
  const pattern = new RegExp(
    `<meta name="theme-color" content="(#[0-9a-f]{6})" media="\\(prefers-color-scheme: ${scheme}\\)"`,
    "i",
  );
  return indexHtml.match(pattern)?.[1]?.toLowerCase();
}

describe("browser colors", () => {
  it("index.html tints the browser with each theme's page background", () => {
    expect(themeColorMeta("light")).toBe(backgroundAfter('[data-theme="light"]'));
    expect(themeColorMeta("dark")).toBe(backgroundAfter('[data-theme="dark"]'));
  });

  it("the manifest's splash background is the light page background", () => {
    const { background_color } = JSON.parse(manifest) as { background_color: string };
    expect(background_color.toLowerCase()).toBe(backgroundAfter('[data-theme="light"]'));
  });
});
