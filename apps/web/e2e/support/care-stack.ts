// Starts the care journey's servers: the API (dev or sandbox profile) on a throwaway data folder,
// and Vite serving the web app. Each returns a handle whose `stop` waits for the process to end.
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const API_PORT = Number(process.env.LOTUS_E2E_API_PORT ?? 8802);
const WEB_PORT = Number(process.env.LOTUS_E2E_WEB_PORT ?? 5182);
export const apiBase = `http://127.0.0.1:${API_PORT}`;
export const webBase = `http://127.0.0.1:${WEB_PORT}`;

const repoRoot = resolve(fileURLToPath(import.meta.url), "../../../../..");

/** Polls a URL every half second, for up to a minute, until it answers without a 5xx. */
async function waitForServer(url: string, name: string) {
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

interface RunningServer {
  stop(): Promise<void>;
}

/** Starts the real API on a throwaway data directory. */
export async function startApi(profile: "dev" | "sandbox"): Promise<RunningServer> {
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
  await waitForServer(`${apiBase}/api/session`, "API");
  return {
    async stop() {
      await stopAndWait(child);
      rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

/** Starts Vite in its own process group (detached): npx runs Vite as a child; both must stop. */
export async function startWeb(): Promise<RunningServer> {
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
  await waitForServer(webBase, "Web app");
  return {
    async stop() {
      // npx wraps Vite, so the whole process group has to go.
      // A negative PID signals the whole process group.
      if (child.pid) process.kill(-child.pid, "SIGTERM");
      await sleep(200);
    },
  };
}

/** Asks a process to stop and resolves once it has exited. */
function stopAndWait(child: ChildProcess) {
  return new Promise<void>((done) => {
    child.once("exit", () => done());
    child.kill("SIGTERM");
  });
}
