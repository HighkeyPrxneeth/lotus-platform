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
 * can open, prove and verify offline (see public/sw.js).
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
    strictPort: true,
    proxy: { "/api": { target: apiOrigin } },
  },
  // snarkjs is only reached from the proving worker, too late for the optimizer to find it unaided.
  optimizeDeps: { include: ["snarkjs"] },
  build: { chunkSizeWarningLimit: 1600 },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
