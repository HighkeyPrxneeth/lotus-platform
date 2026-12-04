// `npm run demo`: a working LOTUS network with history, for showing the system. Plain `npm run
// demo` uses the local ledger; `npm run demo -- --fabric` runs the same story on Hyperledger
// Fabric with FireFly, IPFS and proofs checked by the chaincode. Every run starts empty and seeds
// through the same HTTP API a browser uses.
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
const baseUrl = `http://127.0.0.1:${port}`;

const say = (message: string) => console.log(`\n▸ ${message}`);

/** Runs a command attached to this terminal and throws if it fails. */
function runOrThrow(command: string, args: string[]) {
  if (spawnSync(command, args, { stdio: "inherit" }).status !== 0)
    throw new Error(`${command} ${args.join(" ")} failed`);
}

/**
 * Starts the Fabric network and returns the environment that points the API at a new, empty
 * channel (a separate ledger on the same network), because first-run setup refuses a used one.
 */
function fabricEnvironment() {
  say("Starting the Fabric network");
  runOrThrow("node", ["network/cli.ts", "up"]);
  const channel = `lotus-demo-${Date.now().toString(36)}`;
  runOrThrow("node", ["network/cli.ts", "channel", channel]);
  const folder = resolve("network/.state/channels", channel);
  return {
    LOTUS_LEDGER: "fabric",
    LOTUS_FABRIC_CONFIG: resolve(folder, "gateway.json"),
    LOTUS_FIREFLY_CONFIG: resolve(folder, "firefly.json"),
  };
}

/** Starts the API with the web build. When the API exits, this script exits with it. */
function startApi(ledger: Record<string, string>) {
  const api = spawn("node", ["apps/api/src/main.ts", "local", "--web"], {
    stdio: "inherit",
    env: { ...process.env, ...ledger, PORT: port, LOTUS_DATA_DIR: demoDataDir },
  });
  api.once("exit", (code) => process.exit(code ?? 0));
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.on(signal, () => api.kill("SIGTERM"));
}

/** Polls the API every half second, for up to a minute, until it answers. */
async function waitForApi() {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      if ((await fetch(`${baseUrl}/api/session`)).ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((done) => setTimeout(done, 500));
  }
  throw new Error(`The API did not start on ${baseUrl}.`);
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
  // No session, like a patient's phone: anonymous answers must not carry anyone's cookie.
  const anonymousClient = apiClient(baseUrl);
  const [first, second, third, fourth] = patients.get(lots.recalled.id)!;
  await submitAcknowledgement(anonymousClient, first!, recall.id, 1);
  await submitAcknowledgement(anonymousClient, second!, recall.id, 2);
  await submitAcknowledgement(anonymousClient, third!, recall.id, 3);
  await submitReport(
    anonymousClient,
    fourth!,
    3,
    "Rash on both arms two days after starting the tablets.",
  );
}

function printGuide(link: string, lotNumber: string) {
  const row = (who: string, email: string) => console.log(`  ${who.padEnd(20)} ${email}`);
  console.log(`\nLOTUS demo is running on ${fabric ? "Hyperledger Fabric" : "the local ledger"}.`);
  console.log(`\n  Console   ${baseUrl}/login`);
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
  runOrThrow("npm", ["run", "build"]);
  rmSync(demoDataDir, { recursive: true, force: true });
  startApi(fabric ? fabricEnvironment() : {});
  await waitForApi();
  say(`Seeding organizations, lots and fills${fabric ? ": about four minutes on Fabric" : ""}`);
  const world = await seedWorld(baseUrl);
  say("Recording a recall with anonymous responses, proved with real zero-knowledge proofs");
  await closedRecall(world);
  const { underReview } = world.lots;
  printGuide(await issuePatientLink(world, baseUrl, underReview.code), underReview.lotNumber);
} catch (error) {
  console.error(`LOTUS demo failed: ${(error as Error).message}`);
  process.exit(1);
}
