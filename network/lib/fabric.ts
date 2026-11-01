import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CommandError, tools, waitFor } from "./docker.ts";
import {
  CHAINCODE,
  CHANNEL,
  CRYPTO_DIR,
  ORDERER,
  ORGS,
  STATE_DIR,
  type PeerOrg,
} from "./settings.ts";

/** Paths as seen inside the tools container, where network/.state is mounted at /state. */
const CRYPTO = "/state/crypto";
const PACKAGE = "/state/chaincode/lotus.tgz";
const ORDERER_TLS_CA = `${CRYPTO}/ordererOrganizations/example.com/orderers/${ORDERER.host}/tls/ca.crt`;
const ORDERER_ADMIN_TLS = `${CRYPTO}/ordererOrganizations/example.com/users/Admin@example.com/tls`;
const block = (channel: string) => `/state/channel/${channel}.block`;

const peerTlsCa = (org: PeerOrg) =>
  `${CRYPTO}/peerOrganizations/${org.domain}/peers/${org.peer}/tls/ca.crt`;

/** Environment that makes the peer CLI act as the organization's admin against its own peer. */
const asAdmin = (org: PeerOrg) => ({
  CORE_PEER_LOCALMSPID: org.mspId,
  CORE_PEER_MSPCONFIGPATH: `${CRYPTO}/peerOrganizations/${org.domain}/users/Admin@${org.domain}/msp`,
  CORE_PEER_ADDRESS: `${org.peer}:${org.port}`,
  CORE_PEER_TLS_ENABLED: "true",
  CORE_PEER_TLS_ROOTCERT_FILE: peerTlsCa(org),
});

const ordererFlags = ["-o", `${ORDERER.host}:${ORDERER.port}`, "--tls", "--cafile", ORDERER_TLS_CA];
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
const endorsingPeers = ORGS.flatMap((org) => [
  "--peerAddresses",
  `${org.peer}:${org.port}`,
  "--tlsRootCertFiles",
  peerTlsCa(org),
]);
const definition = (channel: string) => [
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

export async function generateCrypto() {
  if (existsSync(join(CRYPTO_DIR, "peerOrganizations", org1.domain, "msp", "config.yaml")))
    return false;
  await tools(["cryptogen", "generate", "--config=/config/cryptogen.yaml", `--output=${CRYPTO}`]);
  return true;
}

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
    block(channel),
  ]);
  return true;
}

/** osnadmin prints `Status: 200` before the JSON body. */
const jsonAfterStatus = (output: string) => JSON.parse(output.slice(output.indexOf("{")));

export async function joinOrderer(channel: string) {
  const list = await waitFor("the orderer admin API", 60, () =>
    tools(["osnadmin", "channel", "list", ...osnadminFlags]),
  );
  const channels: { name: string }[] = jsonAfterStatus(list).channels ?? [];
  if (channels.some((c) => c.name === channel)) return false;
  await tools([
    "osnadmin",
    "channel",
    "join",
    "--channelID",
    channel,
    "--config-block",
    block(channel),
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
    tools(["peer", "channel", "join", "-b", block(channel)], asAdmin(org)),
  );
  return true;
}

/**
 * Builds the chaincode-as-a-service package: no code, only connection.json telling peers where
 * the chaincode container listens. Returns the package ID the container must announce.
 */
export async function packageChaincode(): Promise<string> {
  const dir = join(STATE_DIR, "chaincode");
  const idFile = join(dir, "package-id");
  if (existsSync(idFile)) return readFileSync(idFile, "utf8").trim();
  mkdirSync(join(dir, "package"), { recursive: true });
  writeFileSync(
    join(dir, "package", "connection.json"),
    JSON.stringify({ address: CHAINCODE.address, dial_timeout: "10s", tls_required: false }),
  );
  writeFileSync(
    join(dir, "package", "metadata.json"),
    JSON.stringify({ type: "ccaas", label: CHAINCODE.label }),
  );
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
    PACKAGE,
    "-C",
    "/state/chaincode/package",
    "metadata.json",
    "code.tar.gz",
  ]);
  const packageId = (
    await tools(["peer", "lifecycle", "chaincode", "calculatepackageid", PACKAGE], asAdmin(org1))
  ).trim();
  writeFileSync(join(dir, "chaincode.env"), `CHAINCODE_ID=${packageId}\n`);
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
  const ids = (installed.installed_chaincodes ?? []).map(
    (c: { package_id: string }) => c.package_id,
  );
  if (ids.includes(packageId)) return false;
  await tools(["peer", "lifecycle", "chaincode", "install", PACKAGE], asAdmin(org));
  return true;
}

export interface CommittedDefinition {
  version: string;
  sequence: number;
}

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
        ...definition(channel),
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
        ...definition(channel),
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
      ...definition(channel),
      ...endorsingPeers,
    ],
    asAdmin(org1),
  );
  return true;
}

/** Submits a transaction as Admin@org1, endorsed by both organizations, and waits for commit. */
function invokeAsOrg1Admin(channel: string, fn: string, args: string[]) {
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
      JSON.stringify({ function: `Lotus:${fn}`, Args: args }),
    ],
    asAdmin(org1),
  );
}

/**
 * Runs `fn` once, treating `alreadyDone` as success so `up` can be rerun. Retries other failures
 * while the freshly started chaincode container connects.
 */
export function invokeOnce(channel: string, fn: string, args: string[], alreadyDone: RegExp) {
  return waitFor(`the ${fn} transaction on ${channel}`, 120, async () => {
    try {
      await invokeAsOrg1Admin(channel, fn, args);
      return true;
    } catch (error) {
      if (error instanceof CommandError && alreadyDone.test(error.output)) return false;
      throw error;
    }
  });
}

/**
 * Waits until every peer knows every other peer on `channel` through gossip. Until then, Fabric
 * Gateway discovery cannot find an Org2 endorser and submissions fail with "no combination of
 * peers can be derived which satisfy the endorsement policy".
 */
/** A channel accepts transactions only once its Raft cluster has elected a leader. */
export function waitForRaftLeader(channel: string) {
  return waitFor(`a Raft leader on ${channel}`, 60, async () => {
    const metrics = await (
      await fetch(`http://127.0.0.1:${ORDERER.operationsPort}/metrics`)
    ).text();
    const pattern = new RegExp(`^consensus_etcdraft_cluster_size\\{channel="${channel}"\\}`, "m");
    const leader = new RegExp(`^consensus_etcdraft_is_leader\\{channel="${channel}"\\} 1`, "m");
    if (!pattern.test(metrics) || !leader.test(metrics))
      throw new Error(`no leader on ${channel} yet`);
  });
}

export function waitForGossip(channel: string) {
  return Promise.all(
    ORGS.map((org) =>
      waitFor(`${org.peer} to discover the other peers on ${channel}`, 90, async () => {
        const metrics = await (
          await fetch(`http://127.0.0.1:${org.operationsPort}/metrics`)
        ).text();
        const pattern = new RegExp(
          `^gossip_membership_total_peers_known\\{channel="${channel}"\\} (\\d+)`,
          "m",
        );
        const known = Number(metrics.match(pattern)?.[1] ?? 0);
        if (known < ORGS.length - 1)
          throw new Error(`${org.peer} knows ${known} peers on ${channel}`);
      }),
    ),
  );
}

export async function channelHeight(org: PeerOrg = org1, channel = CHANNEL): Promise<number> {
  const output = await tools(["peer", "channel", "getinfo", "--channelID", channel], asAdmin(org));
  return JSON.parse(output.slice(output.indexOf("{"))).height;
}
