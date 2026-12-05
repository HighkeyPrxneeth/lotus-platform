/**
 * `npm run research`: the red-team simulations, then the synthetic evaluation, the dataset
 * reproducibility check and the report figures, in dependency order (the timing figure reads the
 * red-team results). Stops at the first failing step.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("..", import.meta.url));
const evaluation = "research/evaluation";
/** The evaluation's own Python environment, which has matplotlib and requests installed. */
const python = `${evaluation}/.venv/bin/python`;

/** Runs one step with its output on this terminal, and exits with its code if it fails. */
function runStep(title: string, command: string, args: string[]): void {
  console.log(`\n== ${title}\n`);
  const { status, error } = spawnSync(command, args, { cwd: repo, stdio: "inherit" });
  if (error || status !== 0) {
    console.error(`\n${title} failed${error ? `: ${error.message}` : ` (exit ${status})`}.`);
    process.exit(status || 1);
  }
}

const started = performance.now();
runStep("Red team (A1–A6)", process.execPath, ["research/redteam/src/run.ts"]);

if (!existsSync(`${repo}${python}`)) {
  console.error(
    `\nPython environment missing. Create it once with:\n  python3 -m venv ${evaluation}/.venv && ${evaluation}/.venv/bin/pip install -r ${evaluation}/requirements.txt`,
  );
  process.exit(1);
}
runStep("Evaluation: lot-exact vs drug-code matching", python, [`${evaluation}/evaluate.py`]);
runStep("Datasets regenerate byte for byte", python, [`${evaluation}/manifest.py`, "verify"]);
runStep("Figures", python, [`${evaluation}/figures.py`]);

console.log(`\nResearch run finished in ${((performance.now() - started) / 1000).toFixed(1)} s.`);
