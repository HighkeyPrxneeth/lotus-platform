// LOTUS development network: `node network/cli.ts up|down|reset|status [--verbose]`.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compose, run, setVerbose } from "./lib/docker.ts";
import {
  approveAndCommit,
  generateChannelBlock,
  generateCrypto,
  installChaincode,
  invokeOnce,
  joinOrderer,
  joinPeer,
  packageChaincode,
  waitForGossip,
} from "./lib/fabric.ts";
import {
  FIREFLY_CLIENT_FILE,
  registerFirefly,
  writeFireflyClientConfig,
  writeFireflyConfigs,
} from "./lib/firefly.ts";
import {
  GATEWAY_FILE,
  identityId,
  readGatewayConfig,
  userIdentity,
  writeGatewayConfig,
} from "./lib/identities.ts";
import {
  DEFAULT_OPERATOR_ID,
  IPFS_API,
  CHANNELS,
  ORGS,
  RELAY_ID,
  STATE_DIR,
  type PeerOrg,
} from "./lib/settings.ts";
import { collectStatus, printTable } from "./lib/status.ts";

const started = Date.now();
const step = (message: string) =>
  console.log(`[${((Date.now() - started) / 1000).toFixed(1).padStart(5)}s] ${message}`);

async function up() {
  await run("docker", ["info", "--format", "{{.ServerVersion}}"]).catch(() => {
    throw new Error("Docker is not reachable. Start the Docker daemon and retry.");
  });
  mkdirSync(STATE_DIR, { recursive: true });
  const org1 = ORGS[0] as PeerOrg;

  step("Building images (cached after the first run)");
  // The chaincode image is independent of the Fabric bootstrap, so build it in the background.
  const chaincodeImage = compose("build", "chaincode");
  chaincodeImage.catch(() => {}); // awaited below; avoids an unhandled rejection if tools fails first
  await compose("up", "--detach", "--build", "tools");

  step((await generateCrypto()) ? "Generated crypto material" : "Reusing crypto material");
  for (const { channel } of CHANNELS)
    if (await generateChannelBlock(channel)) step(`Generated the ${channel} genesis block`);

  step("Starting orderer, peers and IPFS");
  await compose("up", "--detach", "orderer", "peer0-org1", "peer0-org2", "ipfs");
  for (const { channel } of CHANNELS) {
    if (await joinOrderer(channel)) step(`Orderer joined ${channel}`);
    for (const org of ORGS) if (await joinPeer(org, channel)) step(`${org.peer} joined ${channel}`);
  }

  const packageId = await packageChaincode();
  step(`Chaincode package ${packageId}`);
  await chaincodeImage;
  await compose("up", "--detach", "chaincode");
  for (const org of ORGS)
    if (await installChaincode(org, packageId)) step(`Installed chaincode on ${org.peer}`);

  const operatorId =
    readGatewayConfig()?.publicReader.id ?? process.env.LOTUS_OPERATOR_ID ?? DEFAULT_OPERATOR_ID;
  const relay = identityId(userIdentity(org1, "User1").certificate);
  for (const { channel, network } of CHANNELS) {
    if (await approveAndCommit(channel, packageId))
      step(`Approved and committed chaincode on ${channel}`);
    if (await invokeOnce(channel, "Bootstrap", [network, operatorId], /already bootstrapped/))
      step(`Bootstrapped ${channel} as ${network} with operator ${operatorId}`);
    if (
      await invokeOnce(channel, "EnrollIdentity", [org1.mspId, relay, RELAY_ID], /already assigned/)
    )
      step(`Enrolled the anonymous relay identity on ${channel}`);
  }
  writeGatewayConfig(operatorId);
  await Promise.all(CHANNELS.map(({ channel }) => waitForGossip(channel)));
  step("Peers discovered each other on every channel");

  step("Starting FabConnect and FireFly");
  const fireflyServices = ["fabconnect-org1", "fabconnect-org2", "firefly"];
  const configChanged = writeFireflyConfigs();
  await compose("up", "--detach", ...fireflyServices);
  // Config files are bind-mounted, so running containers only see edits after a restart.
  if (configChanged) await compose("restart", ...fireflyServices);
  const listeners = await registerFirefly();
  step(`FireFly contract API and listeners ready (${listeners.join(", ")})`);
  writeFireflyClientConfig();

  writeFileSync(
    join(STATE_DIR, "api.env"),
    [
      "LOTUS_LEDGER=fabric",
      `LOTUS_FABRIC_CONFIG=${GATEWAY_FILE}`,
      `LOTUS_FIREFLY_CONFIG=${FIREFLY_CLIENT_FILE}`,
      `LOTUS_IPFS_API=${IPFS_API}`,
      "",
    ].join("\n"),
  );
  step(`Network ready. Connection files: ${GATEWAY_FILE}, ${FIREFLY_CLIENT_FILE}`);
  await status();
}

async function status() {
  const { rows, healthy } = await collectStatus();
  printTable(rows);
  if (!healthy) process.exitCode = 1;
}

async function down() {
  await compose("down", "--remove-orphans");
  step("Network stopped; ledger data and network/.state are kept.");
}

async function reset() {
  await compose("down", "--volumes", "--remove-orphans");
  rmSync(STATE_DIR, { recursive: true, force: true });
  step("Network removed with its volumes and network/.state.");
}

const commands: Record<string, () => Promise<void>> = { up, down, reset, status };
const [command = "", ...flags] = process.argv.slice(2);
setVerbose(flags.includes("--verbose"));
const action = commands[command];
if (!action) {
  console.error("Usage: node network/cli.ts <up|down|reset|status> [--verbose]");
  process.exit(2);
}
try {
  await action();
} catch (error) {
  console.error(`\nnetwork ${command} failed: ${(error as Error).message}`);
  const cause = (error as Error).cause as Error | undefined;
  if (cause) console.error(`Cause: ${cause.message}`);
  process.exitCode = 1;
}
