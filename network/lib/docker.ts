// Running commands for the network CLI: plain processes, `docker compose` on network/compose.yaml,
// Fabric tools inside the tools container, and a retry helper for slow starters.
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { COMPOSE_FILE } from "./settings.ts";

/** A command that exited with an error; `output` holds everything it printed, for matching on. */
export class CommandError extends Error {
  readonly output: string;

  constructor(command: string, output: string) {
    super(`Command failed: ${command}\n${output.trim()}`);
    this.output = output;
  }
}

let verbose = false;
/** With `--verbose`, every command's output is also streamed to this terminal as it runs. */
export const setVerbose = (value: boolean) => {
  verbose = value;
};

/** Runs a command and resolves with its stdout; rejects with stdout+stderr on a non-zero exit. */
export function runCommand(command: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env: {
        ...process.env,
        // The tools container writes into network/.state as the invoking user, not root.
        LOTUS_UID: String(process.getuid?.() ?? 1000),
        LOTUS_GID: String(process.getgid?.() ?? 1000),
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    // stdout and stderr interleaved, for the error message.
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk;
      output += chunk;
      if (verbose) process.stdout.write(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      output += chunk;
      if (verbose) process.stderr.write(chunk);
    });
    child.on("error", (error) => {
      const notInstalled = (error as NodeJS.ErrnoException).code === "ENOENT";
      reject(notInstalled ? new Error(`${command} is not installed or not on PATH.`) : error);
    });
    child.on("close", (code) => {
      if (code === 0) resolve(stdout);
      else reject(new CommandError(`${command} ${args.join(" ")}`, output));
    });
  });
}

export const compose = (...args: string[]) =>
  runCommand("docker", ["compose", "-f", COMPOSE_FILE, ...args]);

/** Runs a Fabric CLI command in the long-lived tools container, with extra environment. */
export function tools(args: string[], env: Record<string, string> = {}) {
  const envFlags = Object.entries(env).flatMap(([key, value]) => ["-e", `${key}=${value}`]);
  return compose("exec", "-T", ...envFlags, "tools", ...args);
}

/**
 * Retries `attempt` each second until it resolves. After `seconds` it gives up with a timeout
 * error that carries the last failure as its `cause`.
 */
export async function waitFor<T>(
  what: string,
  seconds: number,
  attempt: () => Promise<T>,
): Promise<T> {
  const deadline = Date.now() + seconds * 1000;
  for (;;) {
    try {
      return await attempt();
    } catch (error) {
      if (Date.now() > deadline)
        throw new Error(`Timed out after ${seconds}s waiting for ${what}.`, { cause: error });
      await delay(1000);
    }
  }
}

interface ContainerState {
  service: string;
  state: string;
  health: string;
}

/** Every container of the compose project, running or not, with its health check result. */
export async function containerStates(): Promise<ContainerState[]> {
  const output = await compose("ps", "--all", "--format", "json");
  // Depending on the Docker Compose version, the output is one JSON array or one object per line.
  return output
    .split("\n")
    .filter((line) => line.trim())
    .flatMap((line) => {
      const parsed = JSON.parse(line);
      return Array.isArray(parsed) ? parsed : [parsed];
    })
    .map((container: { Service: string; State: string; Health: string }) => ({
      service: container.Service,
      state: container.State,
      health: container.Health,
    }));
}
