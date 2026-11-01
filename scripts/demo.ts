// A working LOTUS network with history, for showing the system. `npm run demo` uses the local
// ledger; `npm run demo -- --fabric` runs the same story on Fabric, FireFly, IPFS and chaincode
// proofs. Every run starts empty and seeds through the API a browser uses.
import { spawn, spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { resolve } from "node:path";
import { apiClient } from "./seed/client.ts";
import { submitAcknowledgement, submitReport } from "./seed/proofs.ts";
import {
  demoDataDir,
  issuePatientLink,
  operatorEmail,
  PASSWORD,
  seedWorld,
  staffEmail,
  type World,
} from "./seed/world.ts";

const fabric = process.argv.includes("--fabric");
const port = process.env.PORT ?? "8787";
const base = `http://127.0.0.1:${port}`;

const say = (message: string) => console.log(`\n▸ ${message}`);

function run(command: string, args: string[]) {
  if (spawnSync(command, args, { stdio: "inherit" }).status !== 0)
    throw new Error(`${command} ${args.join(" ")} failed`);
}

/** Environment that points the API at a new, empty Fabric channel. */
function fabricEnvironment() {
  say("Starting the Fabric network");
  run("node", ["network/cli.ts", "up"]);
  const channel = `lotus-demo-${Date.now().toString(36)}`;
  run("node", ["network/cli.ts", "channel", channel]);
  const folder = resolve("network/.state/channels", channel);
  return {
    LOTUS_LEDGER: "fabric",
    LOTUS_FABRIC_CONFIG: resolve(folder, "gateway.json"),
    LOTUS_FIREFLY_CONFIG: resolve(folder, "firefly.json"),
  };
}

function startApi(ledger: Record<string, string>) {
  const api = spawn("node", ["apps/api/src/main.ts", "local", "--web"], {
    stdio: "inherit",
    env: { ...process.env, ...ledger, PORT: port, LOTUS_DATA_DIR: demoDataDir },
  });
  api.once("exit", (code) => process.exit(code ?? 0));
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.on(signal, () => api.kill("SIGTERM"));
}

async function waitForApi() {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      if ((await fetch(`${base}/api/session`)).ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((done) => setTimeout(done, 500));
  }
  throw new Error(`The API did not start on ${base}.`);
}

/** A closed recall with real responses, so the safety screens have something to show. */
async function closedRecall({ staff, lots, patients }: World) {
  const { recall } = await staff.Authority.command("recall", {
    lotId: lots.recalled.id,
    classification: 1,
    reason: "Nitrosamine impurity above the acceptable intake limit.",
    instructions: "Do not stop on your own. Contact your pharmacy for a replacement today.",
    fromSignal: false,
  });
  const relay = apiClient(base);
  const [first, second, third, fourth] = patients.get(lots.recalled.id)!;
  await submitAcknowledgement(relay, first!, recall.id, 1);
  await submitAcknowledgement(relay, second!, recall.id, 2);
  await submitAcknowledgement(relay, third!, recall.id, 3);
  await submitReport(relay, fourth!, 3, "Rash on both arms two days after starting the tablets.");
}

function printGuide(link: string, lotNumber: string) {
  const row = (who: string, email: string) => console.log(`  ${who.padEnd(20)} ${email}`);
  console.log(`\nLOTUS demo is running on ${fabric ? "Hyperledger Fabric" : "the local ledger"}.`);
  console.log(`\n  Console   ${base}/login`);
  console.log(`  Password  ${PASSWORD} (every account)\n`);
  row("Operator", operatorEmail);
  row("Manufacturer", staffEmail("Maker"));
  row("Distributor", staffEmail("Carrier"));
  row("Pharmacy", staffEmail("Northside"));
  row("Prescriber", staffEmail("Clinic"));
  row("Safety authority", staffEmail("Authority"));
  row("Auditor", staffEmail("Reviewer"));
  console.log(`\nPatient: open this private prescription link, then follow docs/DEMO.md.`);
  console.log(`\n  ${link}\n`);
  console.log(`Dispense lot ${lotNumber} at Northside Pharmacy, then recall it as the authority.`);
  console.log("Rehearsing again? `npm run demo:refill` adds a new lot and prescription.");
  console.log("Press Ctrl+C to stop.\n");
}

try {
  // Always rebuilt: a stale bundle would quietly show an older app than the code on disk.
  say("Building the web app");
  run("npm", ["run", "build"]);
  rmSync(demoDataDir, { recursive: true, force: true });
  startApi(fabric ? fabricEnvironment() : {});
  await waitForApi();
  say(`Seeding organizations, lots and fills${fabric ? ": about four minutes on Fabric" : ""}`);
  const world = await seedWorld(base);
  say("Recording a recall with anonymous responses, proved with real zero-knowledge proofs");
  await closedRecall(world);
  const { underReview } = world.lots;
  printGuide(await issuePatientLink(world, base, underReview.code), underReview.lotNumber);
} catch (error) {
  console.error(`LOTUS demo failed: ${(error as Error).message}`);
  process.exit(1);
}
