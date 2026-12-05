// The Fabric steps of `npm run network:up`, each run as a Fabric CLI command in the tools
// container and each safe to repeat: it checks what exists first and returns false if it skipped.
//
// Words used below: an MSP (membership service provider) is an organization's set of certificates
// that says who belongs to it. The orderer orders transactions into blocks; with Raft, a
// consensus protocol, the orderers of a channel elect a leader that does this. osnadmin is the
// orderer's admin tool for joining channels. Endorsement means peers run a transaction and sign
// the result; the chaincode's endorsement policy here needs both organizations' peers to sign.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CommandError, tools, waitFor } from "./docker.ts";
import {
  CHAINCODE,
  CHANNEL,
  CONTAINER_CRYPTO_DIR,
  CRYPTO_DIR,
  ORDERER,
  ORGS,
  STATE_DIR,
  peerTlsCa,
  type PeerOrg,
} from "./settings.ts";

/** Paths as seen inside the tools container, where network/.state is mounted at /state. */
const PACKAGE_PATH = "/state/chaincode/lotus.tgz";
const ORDERER_TLS_CA = `${CONTAINER_CRYPTO_DIR}/ordererOrganizations/example.com/orderers/${ORDERER.host}/tls/ca.crt`;
const ORDERER_ADMIN_TLS = `${CONTAINER_CRYPTO_DIR}/ordererOrganizations/example.com/users/Admin@example.com/tls`;
const channelBlockPath = (channel: string) => `/state/channel/${channel}.block`;

/** Environment that makes the peer CLI act as the organization's admin against its own peer. */
const asAdmin = (org: PeerOrg) => ({
  CORE_PEER_LOCALMSPID: org.mspId,
  CORE_PEER_MSPCONFIGPATH: `${CONTAINER_CRYPTO_DIR}/peerOrganizations/${org.domain}/users/Admin@${org.domain}/msp`,
  CORE_PEER_ADDRESS: `${org.peer}:${org.port}`,
  CORE_PEER_TLS_ENABLED: "true",
  CORE_PEER_TLS_ROOTCERT_FILE: peerTlsCa(org),
});

const ordererFlags = ["-o", `${ORDERER.host}:${ORDERER.port}`, "--tls", "--cafile", ORDERER_TLS_CA];
/** osnadmin uses mutual TLS on the orderer's admin port, so it presents a client certificate. */
const osnadminFlags = [
  "-o",
  `${ORDERER.host}:${ORDERER.adminPort}`,
  "--ca-file",
  ORDERER_TLS_CA,
  "--client-cert",
  `${ORDERER_ADMIN_TLS}/client.crt`,
  "--client-key",
  `${ORDERER_ADMIN_TLS}/client.key`,
];
/** Both peers, so a transaction collects the endorsements the policy requires. */
const endorsingPeers = ORGS.flatMap((org) => [
  "--peerAddresses",
  `${org.peer}:${org.port}`,
  "--tlsRootCertFiles",
  peerTlsCa(org),
]);
/** The chaincode definition each organization approves and the channel then commits. */
const chaincodeDefinitionFlags = (channel: string) => [
  "--channelID",
  channel,
  "--name",
  CHAINCODE.name,
  "--version",
  CHAINCODE.version,
  "--sequence",
  String(CHAINCODE.sequence),
  "--signature-policy",
  CHAINCODE.policy,
];

const org1 = ORGS[0] as PeerOrg;

/** Certificates and keys for every node and user, from fabric/cryptogen.yaml. */
export async function generateCrypto() {
  if (existsSync(join(CRYPTO_DIR, "peerOrganizations", org1.domain, "msp", "config.yaml")))
    return false;
  await tools([
    "cryptogen",
    "generate",
    "--config=/config/cryptogen.yaml",
    `--output=${CONTAINER_CRYPTO_DIR}`,
  ]);
  return true;
}

/** A channel's genesis block (its first block, holding its settings), from fabric/configtx.yaml. */
export async function generateChannelBlock(channel: string) {
  if (existsSync(join(STATE_DIR, "channel", `${channel}.block`))) return false;
  mkdirSync(join(STATE_DIR, "channel"), { recursive: true });
  await tools([
    "configtxgen",
    "-configPath",
    "/config",
    "-profile",
    "LotusChannel",
    "-channelID",
    channel,
    "-outputBlock",
    channelBlockPath(channel),
  ]);
  return true;
}

/**
 * Parses the JSON that a Fabric tool prints after a line of text: osnadmin prints `Status: 200`
 * and `peer channel getinfo` prints `Blockchain info:` before the body.
 */
const jsonAfterPrefix = (output: string) => JSON.parse(output.slice(output.indexOf("{")));

export async function joinOrderer(channel: string) {
  const list = await waitFor("the orderer admin API", 60, () =>
    tools(["osnadmin", "channel", "list", ...osnadminFlags]),
  );
  const channels: { name: string }[] = jsonAfterPrefix(list).channels ?? [];
  if (channels.some((joined) => joined.name === channel)) return false;
  await tools([
    "osnadmin",
    "channel",
    "join",
    "--channelID",
    channel,
    "--config-block",
    channelBlockPath(channel),
    ...osnadminFlags,
  ]);
  return true;
}

export async function joinPeer(org: PeerOrg, channel: string) {
  const joined = await waitFor(org.peer, 60, () =>
    tools(["peer", "channel", "list"], asAdmin(org)),
  );
  if (joined.split("\n").includes(channel)) return false;
  // The orderer may still be electing a Raft leader right after joining the channel.
  await waitFor(`${org.peer} to join ${channel}`, 60, () =>
    tools(["peer", "channel", "join", "-b", channelBlockPath(channel)], asAdmin(org)),
  );
  return true;
}

/**
 * Builds the chaincode-as-a-service package: no code, only connection.json telling peers where
 * the chaincode container listens, so the peers need no Docker access to build or run it.
 * Returns the package ID the container must announce.
 */
export async function packageChaincode(): Promise<string> {
  const chaincodeDir = join(STATE_DIR, "chaincode");
  const idFile = join(chaincodeDir, "package-id");
  if (existsSync(idFile)) return readFileSync(idFile, "utf8").trim();
  mkdirSync(join(chaincodeDir, "package"), { recursive: true });
  writeFileSync(
    join(chaincodeDir, "package", "connection.json"),
    JSON.stringify({ address: CHAINCODE.address, dial_timeout: "10s", tls_required: false }),
  );
  writeFileSync(
    join(chaincodeDir, "package", "metadata.json"),
    JSON.stringify({ type: "ccaas", label: CHAINCODE.label }),
  );
  // A Fabric package is a tarball of metadata.json and code.tar.gz, which in turn holds the code
  // (here only connection.json).
  await tools([
    "tar",
    "-czf",
    "/state/chaincode/package/code.tar.gz",
    "-C",
    "/state/chaincode/package",
    "connection.json",
  ]);
  await tools([
    "tar",
    "-czf",
    PACKAGE_PATH,
    "-C",
    "/state/chaincode/package",
    "metadata.json",
    "code.tar.gz",
  ]);
  const packageId = (
    await tools(
      ["peer", "lifecycle", "chaincode", "calculatepackageid", PACKAGE_PATH],
      asAdmin(org1),
    )
  ).trim();
  // compose.yaml passes chaincode.env to the chaincode container, which announces this ID.
  writeFileSync(join(chaincodeDir, "chaincode.env"), `CHAINCODE_ID=${packageId}\n`);
  writeFileSync(idFile, packageId);
  return packageId;
}

export async function installChaincode(org: PeerOrg, packageId: string) {
  const installed = JSON.parse(
    (await tools(
      ["peer", "lifecycle", "chaincode", "queryinstalled", "--output", "json"],
      asAdmin(org),
    )) || "{}",
  );
  const installedIds = (installed.installed_chaincodes ?? []).map(
    (entry: { package_id: string }) => entry.package_id,
  );
  if (installedIds.includes(packageId)) return false;
  await tools(["peer", "lifecycle", "chaincode", "install", PACKAGE_PATH], asAdmin(org));
  return true;
}

interface CommittedDefinition {
  version: string;
  sequence: number;
}

/** The chaincode definition committed on a channel, or null when none is committed yet. */
export async function queryCommitted(
  channel = CHANNEL,
  org = org1,
): Promise<CommittedDefinition | null> {
  try {
    const output = await tools(
      [
        "peer",
        "lifecycle",
        "chaincode",
        "querycommitted",
        "--channelID",
        channel,
        "--name",
        CHAINCODE.name,
        "--output",
        "json",
      ],
      asAdmin(org),
    );
    const { version, sequence } = JSON.parse(output);
    return { version, sequence };
  } catch (error) {
    if (error instanceof CommandError && /namespace \S+ is not defined/.test(error.output))
      return null;
    throw error;
  }
}

/** Approves the definition on `channel` for every organization that has not yet, then commits it. */
export async function approveAndCommit(channel: string, packageId: string) {
  if (await queryCommitted(channel)) return false;
  const readiness = JSON.parse(
    await tools(
      [
        "peer",
        "lifecycle",
        "chaincode",
        "checkcommitreadiness",
        ...chaincodeDefinitionFlags(channel),
        "--output",
        "json",
      ],
      asAdmin(org1),
    ),
  );
  for (const org of ORGS) {
    if (readiness.approvals?.[org.mspId]) continue;
    await tools(
      [
        "peer",
        "lifecycle",
        "chaincode",
        "approveformyorg",
        ...ordererFlags,
        ...chaincodeDefinitionFlags(channel),
        "--package-id",
        packageId,
      ],
      asAdmin(org),
    );
  }
  await tools(
    [
      "peer",
      "lifecycle",
      "chaincode",
      "commit",
      ...ordererFlags,
      ...chaincodeDefinitionFlags(channel),
      ...endorsingPeers,
    ],
    asAdmin(org1),
  );
  return true;
}

/** Submits a transaction as Admin@org1, endorsed by both organizations, and waits for commit. */
function invokeAsOrg1Admin(channel: string, transaction: string, args: string[]) {
  return tools(
    [
      "peer",
      "chaincode",
      "invoke",
      ...ordererFlags,
      "--channelID",
      channel,
      "--name",
      CHAINCODE.name,
      ...endorsingPeers,
      "--waitForEvent",
      "--ctor",
      JSON.stringify({ function: `Lotus:${transaction}`, Args: args }),
    ],
    asAdmin(org1),
  );
}

/**
 * Runs `transaction` once, treating `alreadyDone` as success so `up` can be rerun. Retries other
 * failures while the freshly started chaincode container connects.
 */
export function invokeOnce(
  channel: string,
  transaction: string,
  args: string[],
  alreadyDone: RegExp,
) {
  return waitFor(`the ${transaction} transaction on ${channel}`, 120, async () => {
    try {
      await invokeAsOrg1Admin(channel, transaction, args);
      return true;
    } catch (error) {
      if (error instanceof CommandError && alreadyDone.test(error.output)) return false;
      throw error;
    }
  });
}

/** Reads a node's Prometheus metrics, plain text with one `name{labels} value` sample per line. */
async function readMetrics(operationsPort: number) {
  return (await fetch(`http://127.0.0.1:${operationsPort}/metrics`)).text();
}

/** A channel accepts transactions only once its Raft cluster has elected a leader. */
export function waitForRaftLeader(channel: string) {
  return waitFor(`a Raft leader on ${channel}`, 60, async () => {
    const metrics = await readMetrics(ORDERER.operationsPort);
    const clusterSize = new RegExp(
      `^consensus_etcdraft_cluster_size\\{channel="${channel}"\\}`,
      "m",
    );
    const isLeader = new RegExp(`^consensus_etcdraft_is_leader\\{channel="${channel}"\\} 1`, "m");
    if (!clusterSize.test(metrics) || !isLeader.test(metrics))
      throw new Error(`no leader on ${channel} yet`);
  });
}

/**
 * Waits until every peer knows every other peer on `channel` through gossip, the protocol peers
 * use to find each other and share blocks. Until then, Fabric Gateway discovery cannot find an
 * Org2 endorser and submissions fail with "no combination of peers can be derived which satisfy
 * the endorsement policy".
 */
export function waitForGossip(channel: string) {
  return Promise.all(
    ORGS.map((org) =>
      waitFor(`${org.peer} to discover the other peers on ${channel}`, 90, async () => {
        const metrics = await readMetrics(org.operationsPort);
        const knownPeers = new RegExp(
          `^gossip_membership_total_peers_known\\{channel="${channel}"\\} (\\d+)`,
          "m",
        );
        const known = Number(metrics.match(knownPeers)?.[1] ?? 0);
        if (known < ORGS.length - 1)
          throw new Error(`${org.peer} knows ${known} peers on ${channel}`);
      }),
    ),
  );
}

/** The number of blocks on a channel, as one peer sees it. */
export async function channelHeight(org: PeerOrg = org1, channel = CHANNEL): Promise<number> {
  const output = await tools(["peer", "channel", "getinfo", "--channelID", channel], asAdmin(org));
  return jsonAfterPrefix(output).height;
}
