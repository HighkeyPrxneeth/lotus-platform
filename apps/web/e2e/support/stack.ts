// Starts the supply journey's servers: the API on a throwaway local ledger, and Vite serving the
// web app in front of it.
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(fileURLToPath(import.meta.url), "../../../../..");

/** Polls a URL every quarter second, for up to 30 seconds, until it answers without a 5xx. */
async function waitForServer(url: string, name: string) {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      if ((await fetch(url)).status < 500) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((done) => setTimeout(done, 250));
  }
  throw new Error(`${name} did not start at ${url}`);
}

/**
 * Starts a server in its own process group (detached), so stopping the group also stops anything
 * it started, such as Vite under npx. Only stderr lines that mention an error are shown.
 */
function startServer(command: string, args: string[], env: Record<string, string>, name: string) {
  const child = spawn(command, args, {
    cwd: repoRoot,
    env: { ...process.env, ...env },
    stdio: ["ignore", "ignore", "pipe"],
    detached: true,
  });
  child.stderr?.on("data", (chunk: Buffer) => {
    const text = chunk.toString();
    if (/error/i.test(text)) console.error(`[${name}] ${text.trim()}`);
  });
  return child;
}

export interface Stack {
  api: string;
  web: string;
  stop: () => void;
}

/**
 * A throwaway local-ledger API and a Vite server in front of it. Each run starts from an empty
 * ledger, so the flow never depends on what an earlier run left behind.
 */
export async function startStack(apiPort: number, webPort: number): Promise<Stack> {
  const dataDir = mkdtempSync(join(tmpdir(), "lotus-e2e-"));
  const api = `http://127.0.0.1:${apiPort}`;
  const web = `http://127.0.0.1:${webPort}`;
  const children: ChildProcess[] = [
    startServer(
      "node",
      ["apps/api/src/main.ts", "dev"],
      { PORT: String(apiPort), LOTUS_DATA_DIR: dataDir },
      "api",
    ),
    startServer(
      "npx",
      [
        "--no-install",
        "vite",
        "apps/web",
        "--port",
        String(webPort),
        "--strictPort",
        "--host",
        "127.0.0.1",
      ],
      { LOTUS_API_ORIGIN: api },
      "web",
    ),
  ];
  const stop = () => {
    for (const child of children)
      if (child.pid)
        try {
          // A negative PID signals the whole process group.
          process.kill(-child.pid, "SIGTERM");
        } catch {
          // Already gone.
        }
    rmSync(dataDir, { recursive: true, force: true });
  };
  process.once("exit", stop);
  await waitForServer(`${api}/api/session`, "API");
  await waitForServer(web, "Web server");
  return { api, web, stop };
}
