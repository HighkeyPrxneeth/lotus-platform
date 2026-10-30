import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(fileURLToPath(import.meta.url), "../../../../..");

async function waitFor(url: string, name: string) {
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

function start(command: string, args: string[], env: Record<string, string>, name: string) {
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
    start(
      "node",
      ["apps/api/src/main.ts", "dev"],
      { PORT: String(apiPort), LOTUS_DATA_DIR: dataDir },
      "api",
    ),
    start(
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
          process.kill(-child.pid, "SIGTERM");
        } catch {
          // Already gone.
        }
    rmSync(dataDir, { recursive: true, force: true });
  };
  process.once("exit", stop);
  await waitFor(`${api}/api/session`, "API");
  await waitFor(web, "Web server");
  return { api, web, stop };
}
