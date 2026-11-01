import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

export const API_PORT = Number(process.env.LOTUS_E2E_API_PORT ?? 8802);
export const WEB_PORT = Number(process.env.LOTUS_E2E_WEB_PORT ?? 5182);
export const apiBase = `http://127.0.0.1:${API_PORT}`;
export const webBase = `http://127.0.0.1:${WEB_PORT}`;

const repoRoot = resolve(fileURLToPath(import.meta.url), "../../../../..");

async function waitFor(url: string, name: string) {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      if ((await fetch(url)).status < 500) return;
    } catch {
      // Not listening yet.
    }
    await sleep(500);
  }
  throw new Error(`${name} did not start at ${url}`);
}

export interface RunningApi {
  stop(): Promise<void>;
}

/** Starts the real API on a throwaway data directory. */
export async function startApi(profile: "dev" | "sandbox"): Promise<RunningApi> {
  const dataDir = mkdtempSync(join(tmpdir(), "lotus-e2e-"));
  const child = spawn("node", ["apps/api/src/main.ts", profile], {
    cwd: repoRoot,
    env: {
      ...process.env,
      PORT: String(API_PORT),
      LOTUS_DATA_DIR: dataDir,
      // The sandbox replays public data on its own local ledger, whatever the run is testing.
      ...(profile === "sandbox" ? { LOTUS_LEDGER: "local" } : {}),
    },
    stdio: "inherit",
  });
  await waitFor(`${apiBase}/api/session`, "API");
  return {
    async stop() {
      await stop(child);
      rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

export async function startWeb(): Promise<RunningApi> {
  const child = spawn(
    "npx",
    ["vite", "--port", String(WEB_PORT), "--strictPort", "--host", "127.0.0.1"],
    {
      cwd: resolve(repoRoot, "apps/web"),
      env: { ...process.env, LOTUS_API_ORIGIN: apiBase },
      stdio: "ignore",
      detached: true,
    },
  );
  await waitFor(webBase, "Web app");
  return {
    async stop() {
      // npx wraps Vite, so the whole process group has to go.
      if (child.pid) process.kill(-child.pid, "SIGTERM");
      await sleep(200);
    },
  };
}

function stop(child: ChildProcess) {
  return new Promise<void>((done) => {
    child.once("exit", () => done());
    child.kill("SIGTERM");
  });
}
