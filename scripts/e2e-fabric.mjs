// `npm run test:e2e:fabric`: drives every browser journey through the real stack: Fabric,
// FireFly, IPFS and chaincode proofs. Each journey gets its own empty channel, because first-run
// setup refuses a ledger that is already in use. Needs a running network (npm run network:up)
// and CHROMIUM_PATH. Name journeys to run only those: `npm run test:e2e:fabric -- patient`.
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const requested = process.argv.slice(2);
const flows = requested.length ? requested : ["supply", "patient", "care"];

/** Runs a command attached to this terminal and says whether it exited cleanly. */
const succeeds = (command, args, env = {}) =>
  spawnSync(command, args, { stdio: "inherit", env: { ...process.env, ...env } }).status === 0;

for (const flow of flows) {
  // A base-36 timestamp keeps the channel name short and different on every run.
  const channel = `lotus-e2e-${flow}-${Date.now().toString(36)}`;
  if (!succeeds("node", ["network/cli.ts", "channel", channel])) process.exit(1);
  const folder = resolve("network/.state/channels", channel);
  const passed = succeeds("npm", ["run", `e2e:${flow}`, "-w", "apps/web"], {
    LOTUS_LEDGER: "fabric",
    LOTUS_FABRIC_CONFIG: resolve(folder, "gateway.json"),
    LOTUS_FIREFLY_CONFIG: resolve(folder, "firefly.json"),
    LOTUS_IPFS_API: "http://127.0.0.1:15001",
  });
  if (!passed) process.exit(1);
}
console.log(`Passed on Fabric: ${flows.join(", ")}`);
