import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { COMPOSE_FILE } from "./settings.ts";

export class CommandError extends Error {
  readonly output: string;

  constructor(command: string, output: string) {
    super(`Command failed: ${command}\n${output.trim()}`);
    this.output = output;
  }
}

let verbose = false;
export const setVerbose = (value: boolean) => {
  verbose = value;
};

/** Runs a command and resolves with its stdout; rejects with stdout+stderr on a non-zero exit. */
export function run(command: string, args: string[]): Promise<string> {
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
    child.on("error", (error) =>
      reject(
        (error as NodeJS.ErrnoException).code === "ENOENT"
          ? new Error(`${command} is not installed or not on PATH.`)
          : error,
      ),
    );
    child.on("close", (code) =>
      code === 0
        ? resolve(stdout)
        : reject(new CommandError(`${command} ${args.join(" ")}`, output)),
    );
  });
}

export const compose = (...args: string[]) =>
  run("docker", ["compose", "-f", COMPOSE_FILE, ...args]);

/** Runs a Fabric CLI command in the long-lived tools container. */
export function tools(args: string[], env: Record<string, string> = {}) {
  const flags = Object.entries(env).flatMap(([key, value]) => ["-e", `${key}=${value}`]);
  return compose("exec", "-T", ...flags, "tools", ...args);
}

/** Retries `attempt` until it resolves or `seconds` elapse, then rethrows the last error. */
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

export interface ContainerState {
  service: string;
  state: string;
  health: string;
}

export async function containerStates(): Promise<ContainerState[]> {
  const output = await compose("ps", "--all", "--format", "json");
  return output
    .split("\n")
    .filter((line) => line.trim())
    .flatMap((line) => {
      const parsed = JSON.parse(line);
      return Array.isArray(parsed) ? parsed : [parsed];
    })
    .map((c: { Service: string; State: string; Health: string }) => ({
      service: c.Service,
      state: c.State,
      health: c.Health,
    }));
}
