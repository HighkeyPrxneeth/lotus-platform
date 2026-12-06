// The LOTUS development network: `node network/cli.ts up|down|reset|status|channel [--verbose]`.
//
// Words used below: Hyperledger Fabric is the permissioned blockchain that holds the ledger. A
// peer keeps a copy of the ledger and runs the contract (the chaincode); the orderer puts
// transactions into blocks. A channel is a separate ledger shared by the same peers. FireFly is a
// REST gateway in front of Fabric, and IPFS (here the Kubo daemon) stores encrypted documents.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compose, runCommand, setVerbose, waitFor } from "./lib/docker.ts";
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
  type GatewayConfig,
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
/** Prints a progress line with the seconds since the command started. */
const progress = (message: string) =>
  console.log(`[${((Date.now() - started) / 1000).toFixed(1).padStart(5)}s] ${message}`);

const org1 = ORGS[0] as PeerOrg;

/** The certificate identity of Org1's User1, which the anonymous relay signs with. */
const relayIdentityId = () => identityId(userIdentity(org1, "User1").certificate);

/**
 * `up` builds and starts everything, phase by phase. Every phase checks what already exists and
 * skips it, so `up` can be rerun after a failure or a chaincode edit.
 */
async function up() {
  await checkDocker();
  mkdirSync(STATE_DIR, { recursive: true });
  const { chaincodeImage } = await buildImages();
  await generateCryptoAndBlocks();
  await startNodesAndJoinChannels();
  const packageId = await installChaincodeService(chaincodeImage);
  await bootstrapChannels(packageId);
  await startFirefly();
  writeApiEnv();
  progress(`Network ready. Connection files: ${GATEWAY_FILE}, ${FIREFLY_CLIENT_FILE}`);
  await status();
}

async function checkDocker() {
  await runCommand("docker", ["info", "--format", "{{.ServerVersion}}"]).catch(() => {
    throw new Error("Docker is not reachable. Start the Docker daemon and retry.");
  });
}

/**
 * Starts the chaincode image build in the background and builds the tools container meanwhile.
 * The build promise comes back inside an object: an async function returning a bare promise would
 * wait for it, and the build should only be waited for once the chaincode is packaged.
 */
async function buildImages() {
  progress("Building images (cached after the first run)");
  // The chaincode image is independent of the Fabric bootstrap, so build it in the background.
  const chaincodeImage = compose("build", "chaincode");
  // Awaited later; this catch avoids an unhandled rejection if the tools step fails first.
  chaincodeImage.catch(() => {});
  await compose("up", "--detach", "--build", "tools");
  return { chaincodeImage };
}

/** Certificates for every node and user (cryptogen), then each channel's genesis block. */
async function generateCryptoAndBlocks() {
  progress((await generateCrypto()) ? "Generated crypto material" : "Reusing crypto material");
  for (const { channel } of CHANNELS)
    if (await generateChannelBlock(channel)) progress(`Generated the ${channel} genesis block`);
}

async function startNodesAndJoinChannels() {
  progress("Starting orderer, peers and IPFS");
  await compose("up", "--detach", "orderer", "peer0-org1", "peer0-org2", "ipfs");
  for (const { channel } of CHANNELS) {
    if (await joinOrderer(channel)) progress(`Orderer joined ${channel}`);
    for (const org of ORGS)
      if (await joinPeer(org, channel)) progress(`${org.peer} joined ${channel}`);
  }
}

/**
 * Packages the chaincode as a service (a package that holds only the address of the chaincode
 * container), starts that container once its image is built, and installs the package on both
 * peers. Returns the package ID.
 */
async function installChaincodeService(chaincodeImage: Promise<string>) {
  const packageId = await packageChaincode();
  progress(`Chaincode package ${packageId}`);
  await chaincodeImage;
  await compose("up", "--detach", "chaincode");
  for (const org of ORGS)
    if (await installChaincode(org, packageId)) progress(`Installed chaincode on ${org.peer}`);
  return packageId;
}

/**
 * On every channel: approves and commits the chaincode, runs Bootstrap with the operator ID and
 * enrolls the anonymous relay's certificate. Then writes gateway.json and waits for gossip, the
 * peers' way of discovering each other, which the API needs before it can reach both of them.
 */
async function bootstrapChannels(packageId: string) {
  const operatorId =
    readGatewayConfig()?.publicReader.id ?? process.env.LOTUS_OPERATOR_ID ?? DEFAULT_OPERATOR_ID;
  const relay = relayIdentityId();
  for (const { channel, network } of CHANNELS) {
    if (await approveAndCommit(channel, packageId))
      progress(`Approved and committed chaincode on ${channel}`);
    if (await invokeOnce(channel, "Bootstrap", [network, operatorId], /already bootstrapped/))
      progress(`Bootstrapped ${channel} as ${network} with operator ${operatorId}`);
    if (
      await invokeOnce(channel, "EnrollIdentity", [org1.mspId, relay, RELAY_ID], /already assigned/)
    )
      progress(`Enrolled the anonymous relay identity on ${channel}`);
  }
  writeGatewayConfig(operatorId);
  await Promise.all(CHANNELS.map(({ channel }) => waitForGossip(channel)));
  progress("Peers discovered each other on every channel");
}

/** FabConnect is FireFly's connector to Fabric, one per organization; FireFly sits in front. */
async function startFirefly() {
  progress("Starting FabConnect and FireFly");
  const fireflyServices = ["fabconnect-org1", "fabconnect-org2", "firefly"];
  const configChanged = writeFireflyConfigs();
  await compose("up", "--detach", ...fireflyServices);
  // Config files are bind-mounted, so running containers only see edits after a restart.
  if (configChanged) await compose("restart", ...fireflyServices);
  const listeners = await registerFirefly();
  progress(`FireFly contract API and listeners ready (${listeners.join(", ")})`);
  writeFireflyClientConfig();
}

/** Environment settings for a person who wants to start the API against this network by hand. */
function writeApiEnv() {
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

  await createChannel(name, gateway.publicReader.id);
  mkdirSync(folder, { recursive: true });
  const listener = await listenOnChannel(name);
  writeChannelConnectionFiles(name, folder, gateway, listener);
  progress(`Channel ${name} ready. Connection files: ${folder}`);
}

/** Joins the orderer and both peers to a new channel and deploys and bootstraps the chaincode. */
async function createChannel(name: string, operatorId: string) {
  await generateChannelBlock(name);
  await joinOrderer(name);
  for (const org of ORGS) await joinPeer(org, name);
  await waitForRaftLeader(name);
  await approveAndCommit(name, await packageChaincode());
  const relay = relayIdentityId();
  await invokeOnce(name, "Bootstrap", [name, operatorId], /already bootstrapped/);
  await invokeOnce(name, "EnrollIdentity", [org1.mspId, relay, RELAY_ID], /already assigned/);
  await waitForGossip(name);
}

/**
 * FabConnect only serves the channels in its configuration, so the configuration is written
 * again to include the new one and FabConnect is restarted. Returns the channel's FireFly event
 * listener name.
 */
async function listenOnChannel(name: string) {
  writeFireflyConfigs();
  await compose("restart", "fabconnect-org1", "fabconnect-org2");
  return waitFor("FabConnect to serve the channel", 60, () => registerChannelListeners(name));
}

/**
 * The channel's own gateway.json and firefly.json, copied from the network's and pointed at the
 * channel. Only the operator and relay identities are carried over: the API enrolls staff afresh.
 */
function writeChannelConnectionFiles(
  name: string,
  folder: string,
  gateway: GatewayConfig,
  listener: string,
) {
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
}

async function status() {
  const { rows, healthy } = await collectStatus();
  printTable(rows);
  if (!healthy) process.exitCode = 1;
}

async function down() {
  await compose("down", "--remove-orphans");
  progress("Network stopped; ledger data and network/.state are kept.");
}

async function reset() {
  await compose("down", "--volumes", "--remove-orphans");
  rmSync(STATE_DIR, { recursive: true, force: true });
  progress("Network removed with its volumes and network/.state.");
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
