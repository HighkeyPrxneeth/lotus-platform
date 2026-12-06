// Tests for serving the built web app: how long browsers may keep each kind of file.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { startService } from "./support/harness.ts";

/**
 * A tiny stand-in for apps/web/dist: a page, a hashed bundle and an unhashed public file. It is
 * removed when the test ends.
 */
function fakeWebBuild(t: TestContext): string {
  const dist = mkdtempSync(join(tmpdir(), "lotus-web-dist-"));
  t.after(() => rmSync(dist, { recursive: true, force: true }));
  mkdirSync(join(dist, "assets"));
  writeFileSync(join(dist, "index.html"), "<!doctype html><title>LOTUS</title>");
  writeFileSync(join(dist, "assets", "app-C2POb-dI.js"), "console.log('app');");
  writeFileSync(join(dist, "theme-init.js"), "// theme");
  return dist;
}

test("hashed bundles are cached for a year; pages and other files are not", async (t) => {
  const { base } = await startService(t, { webDist: fakeWebBuild(t) });
  const cacheControl = async (path: string) =>
    (await fetch(`${base}${path}`)).headers.get("cache-control");
  // A bundle's name changes whenever its content does, so a cached copy is never stale.
  assert.equal(
    await cacheControl("/assets/app-C2POb-dI.js"),
    "public, max-age=31536000, immutable",
  );
  assert.equal(await cacheControl("/"), "no-cache");
  assert.equal(await cacheControl("/theme-init.js"), "no-store");
});
