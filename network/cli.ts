// LOTUS development network: `node network/cli.ts up|down|reset|status|channel [--verbose]`.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compose, run, setVerbose, waitFor } from "./lib/docker.ts";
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
  waitForRaftLeader,
} from "./lib/fabric.ts";
import {
  FIREFLY_CLIENT_FILE,
  registerChannelListeners,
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
  EXTRA_CHANNELS_DIR,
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

/**
 * Adds a fresh, empty ledger to the running network: same peers and chaincode, its own world state.
 * A channel is single use, because first-run setup refuses a ledger that already holds business
 * state, so each demo or browser test run takes one and `npm run network:reset` clears them all.
 */
async function addChannel(name: string | undefined) {
  if (!name || !/^lotus-[a-z0-9-]{1,40}$/.test(name))
    throw new Error("Name the channel lotus-<lowercase letters, digits or dashes>.");
  const gateway = readGatewayConfig();
  if (!gateway || !existsSync(FIREFLY_CLIENT_FILE))
    throw new Error("The network has no connection files yet: run `npm run network:up` first.");
  const folder = join(EXTRA_CHANNELS_DIR, name);
  if (existsSync(join(folder, "gateway.json")))
    throw new Error(`Channel ${name} already exists on this network.`);

  await generateChannelBlock(name);
  await joinOrderer(name);
  for (const org of ORGS) await joinPeer(org, name);
  await waitForRaftLeader(name);
  await approveAndCommit(name, await packageChaincode());
  const org1 = ORGS[0] as PeerOrg;
  const relay = identityId(userIdentity(org1, "User1").certificate);
  await invokeOnce(name, "Bootstrap", [name, gateway.publicReader.id], /already bootstrapped/);
  await invokeOnce(name, "EnrollIdentity", [org1.mspId, relay, RELAY_ID], /already assigned/);
  await waitForGossip(name);

  mkdirSync(folder, { recursive: true });
  writeFireflyConfigs();
  await compose("restart", "fabconnect-org1", "fabconnect-org2");
  const listener = await waitFor("FabConnect to serve the channel", 60, () =>
    registerChannelListeners(name),
  );

  const { [gateway.publicReader.id]: operator, [RELAY_ID]: relayIdentity } = gateway.identities;
  writeFileSync(
    join(folder, "gateway.json"),
    JSON.stringify({
      ...gateway,
      network: name,
      channel: name,
      identities: { [gateway.publicReader.id]: operator, [RELAY_ID]: relayIdentity },
    }),
    { mode: 0o600 },
  );
  const firefly = JSON.parse(readFileSync(FIREFLY_CLIENT_FILE, "utf8"));
  writeFileSync(
    join(folder, "firefly.json"),
    JSON.stringify({ ...firefly, channel: name, listener: { name: listener, topic: listener } }),
  );
  step(`Channel ${name} ready. Connection files: ${folder}`);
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

const [command = "", ...flags] = process.argv.slice(2);
const commands: Record<string, () => Promise<void>> = {
  up,
  down,
  reset,
  status,
  channel: () => addChannel(flags[0]),
};
setVerbose(flags.includes("--verbose"));
const action = commands[command];
if (!action) {
  console.error("Usage: node network/cli.ts <up|down|reset|status|channel <name>> [--verbose]");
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
