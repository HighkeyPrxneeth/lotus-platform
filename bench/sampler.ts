// Samples container CPU while Caliper runs, so each round can show which component was busy.
import { execFile } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";

const exec = promisify(execFile);

export interface CpuSample {
  at: number;
  /** Percent of one core, per container. */
  cpu: Record<string, number>;
}

/**
 * Reads `docker stats` until `stop`, which returns every sample. Each reading itself takes a
 * second or two (Docker measures CPU over an interval), then the loop pauses 500 ms.
 */
export function startCpuSampler(containers: readonly string[]) {
  const samples: CpuSample[] = [];
  let running = true;
  const loop = (async () => {
    while (running) {
      const { stdout } = await exec("docker", [
        "stats",
        "--no-stream",
        "--format",
        "{{.Name}} {{.CPUPerc}}",
        ...containers,
      ]);
      // Each line is `<container> <percent>%`; parseFloat ignores the trailing %.
      const cpu = Object.fromEntries(
        stdout
          .trim()
          .split("\n")
          .map((line) => {
            const [name, percent] = line.split(" ");
            return [name, Number.parseFloat(percent!)];
          }),
      );
      samples.push({ at: Date.now(), cpu });
      await delay(500);
    }
  })();
  return {
    async stop() {
      running = false;
      await loop;
      return samples;
    },
  };
}
