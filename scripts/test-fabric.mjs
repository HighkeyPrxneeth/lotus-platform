// Runs the Fabric tests on a channel of their own, so nothing lands on the operational ledger.
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const channel = `lotus-test-${Date.now().toString(36)}`;
const run = (command, args, env = {}) =>
  spawnSync(command, args, { stdio: "inherit", env: { ...process.env, ...env } }).status === 0;

if (!run("node", ["network/cli.ts", "channel", channel])) process.exit(1);
const folder = resolve("network/.state/channels", channel);
const passed =
  run("node", ["--test", "network/test/smoke.test.ts"]) &&
  run("npm", ["run", "test:integration", "-w", "apps/api"], {
    LOTUS_FABRIC_CONFIG: resolve(folder, "gateway.json"),
    LOTUS_FIREFLY_CONFIG: resolve(folder, "firefly.json"),
  });
process.exit(passed ? 0 : 1);
