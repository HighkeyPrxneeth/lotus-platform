// `npm run test:fabric`: the Fabric smoke tests, then the API's integration tests, against the
// running network. The smoke tests (network/test/smoke.test.ts) use the shared lotus-smoke
// channel. The integration tests get a new, empty channel made here, so nothing they write lands
// on the operational ledger (lotus-operations).
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

// A base-36 timestamp keeps the channel name short and different on every run.
const channel = `lotus-test-${Date.now().toString(36)}`;

/** Runs a command attached to this terminal and says whether it exited cleanly. */
const succeeds = (command, args, env = {}) =>
  spawnSync(command, args, { stdio: "inherit", env: { ...process.env, ...env } }).status === 0;

if (!succeeds("node", ["network/cli.ts", "channel", channel])) process.exit(1);
const folder = resolve("network/.state/channels", channel);
// `&&` stops at the first failure: the integration tests run only if the smoke tests pass.
const passed =
  succeeds("node", ["--test", "network/test/smoke.test.ts"]) &&
  succeeds("npm", ["run", "test:integration", "-w", "apps/api"], {
    LOTUS_FABRIC_CONFIG: resolve(folder, "gateway.json"),
    LOTUS_FIREFLY_CONFIG: resolve(folder, "firefly.json"),
  });
process.exit(passed ? 0 : 1);
