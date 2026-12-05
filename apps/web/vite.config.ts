// Build, development server and unit test settings for the web app. Vite bundles the React code,
// the Tailwind plugin compiles the styles, and a small custom plugin writes the service worker.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Configurable so several local stacks can run side by side without port clashes.
const apiOrigin = process.env.LOTUS_API_ORIGIN ?? "http://127.0.0.1:8787";

/**
 * Emits the service worker with the hashed bundle names inlined, so the installed patient app
 * can open, prove and verify offline (see public/sw.js). The build gives every bundle a name with a
 * content hash in it (assets/index-3f9a1c.js), which changes on every release, so the list cannot
 * be written by hand: public/sw.js holds the placeholder __ASSET_LIST__ and this plugin swaps in
 * the real names as a JSON array.
 */
function offlineShell(): Plugin {
  return {
    name: "lotus-offline-shell",
    apply: "build",
    generateBundle(_options, bundle) {
      const assets = Object.keys(bundle)
        .filter((name) => name.startsWith("assets/"))
        .map((name) => `/${name}`);
      const template = readFileSync(new URL("./public/sw.js", import.meta.url), "utf8");
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: template.replace("__ASSET_LIST__", JSON.stringify(assets)),
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), offlineShell()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: {
    port: 5173,
    // Fail if the port is taken instead of quietly moving to another one, so links and tools that
    // expect this port keep working.
    strictPort: true,
    // In development the page and the API run on different ports. The proxy forwards /api calls
    // so the browser sees one origin, as in production, and the session cookie and the API's
    // same-origin checks work unchanged.
    proxy: { "/api": { target: apiOrigin } },
  },
  // snarkjs is only reached from the proving worker, too late for the optimizer to find it unaided.
  optimizeDeps: { include: ["snarkjs"] },
  // The size (in kB) at which Vite warns about a big chunk. The cryptography libraries make some
  // chunks large by nature, so the limit is raised to keep the build output quiet.
  build: { chunkSizeWarningLimit: 1600 },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
