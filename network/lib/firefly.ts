// Configuration and registration for Hyperledger FireFly, a REST gateway in front of Fabric.
// FireFly reaches Fabric through FabConnect, a connector service (one per organization here) that
// signs and submits transactions with the Fabric SDK. FireFly runs in gateway mode: one namespace
// per organization, each with its own FabConnect, its own signing key and the LOTUS contract API.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { waitFor } from "./docker.ts";
import { identityId, userIdentity } from "./identities.ts";
import {
  CHAINCODE,
  CHANNEL,
  CONTAINER_CRYPTO_DIR,
  CHANNELS,
  EXTRA_CHANNELS_DIR,
  CRYPTO_DIR,
  FIREFLY_PORT,
  NETWORK_DIR,
  ORDERER,
  ORGS,
  STATE_DIR,
  peerTlsCa,
  type PeerOrg,
} from "./settings.ts";

const FIREFLY_DIR = join(STATE_DIR, "firefly");
export const FIREFLY_CLIENT_FILE = join(STATE_DIR, "firefly.json");
export const FIREFLY_URL = `http://127.0.0.1:${FIREFLY_PORT}`;
/** The contract interface (FFI): the chaincode's methods and events, described for FireFly. */
const CONTRACT_INTERFACE = JSON.parse(
  readFileSync(join(NETWORK_DIR, "firefly", "lotus.ffi.json"), "utf8"),
);
const API_NAME = "lotus";

/**
 * FireFly signing key for a certificate: `<MSP>::x509::<subject>::<issuer>`. FireFly passes the
 * subject's CN to FabConnect, which signs with the matching user from its connection profile.
 */
export const fireflyKey = (mspId: string, certificate: string) =>
  `${mspId}::${identityId(certificate)}`;

/**
 * Embedded cryptogen users of an organization, keyed by `User1@org1.example.com` etc. Paths are as
 * mounted inside the FabConnect containers; each msp folder holds one key and one certificate.
 */
function embeddedUsers(org: PeerOrg) {
  const usersDir = join(CRYPTO_DIR, "peerOrganizations", org.domain, "users");
  return Object.fromEntries(
    readdirSync(usersDir).map((name) => {
      const msp = join(usersDir, name, "msp");
      const onlyFileInContainer = (dir: string) =>
        `${CONTAINER_CRYPTO_DIR}/peerOrganizations/${org.domain}/users/${name}/msp/${dir}/${readdirSync(join(msp, dir))[0]}`;
      return [
        name,
        {
          key: { path: onlyFileInContainer("keystore") },
          cert: { path: onlyFileInContainer("signcerts") },
        },
      ];
    }),
  );
}

/** The Fabric SDK's client settings. BCCSP is Fabric's crypto provider; SW means software keys. */
const clientSection = (ownOrg: PeerOrg) => ({
  organization: ownOrg.mspId,
  credentialStore: { path: "/data/wallet", cryptoStore: { path: "/data/wallet" } },
  BCCSP: {
    security: {
      enabled: true,
      default: { provider: "SW" },
      hashAlgorithm: "SHA2",
      level: 256,
      softVerify: true,
    },
  },
});

const organizationsSection = () =>
  Object.fromEntries(
    ORGS.map((org) => [
      org.mspId,
      {
        mspid: org.mspId,
        peers: [org.peer],
        // The SDK needs a CA entry per organization; no CA server runs because every identity
        // is a pre-generated cryptogen user.
        certificateAuthorities: [`ca.${org.domain}`],
        users: embeddedUsers(org),
      },
    ]),
  );

const peersSection = () =>
  Object.fromEntries(
    ORGS.map((org) => [
      org.peer,
      {
        url: `grpcs://${org.peer}:${org.port}`,
        tlsCACerts: { path: peerTlsCa(org) },
        grpcOptions: { "ssl-target-name-override": org.peer },
      },
    ]),
  );

const orderersSection = () => ({
  [ORDERER.host]: {
    url: `grpcs://${ORDERER.host}:${ORDERER.port}`,
    tlsCACerts: {
      path: `${CONTAINER_CRYPTO_DIR}/ordererOrganizations/example.com/orderers/${ORDERER.host}/tls/ca.crt`,
    },
    grpcOptions: { "ssl-target-name-override": ORDERER.host },
  },
});

/** Every served channel, with both peers taking every role. */
const channelsSection = () =>
  Object.fromEntries(
    servedChannels().map((channel) => [
      channel,
      {
        orderers: [ORDERER.host],
        peers: Object.fromEntries(
          ORGS.map((org) => [
            org.peer,
            { endorsingPeer: true, chaincodeQuery: true, ledgerQuery: true, eventSource: true },
          ]),
        ),
      },
    ]),
  );

const certificateAuthoritiesSection = () =>
  Object.fromEntries(
    ORGS.map((org) => [
      `ca.${org.domain}`,
      {
        url: `https://ca.${org.domain}:7054`,
        caName: `ca.${org.domain}`,
        tlsCACerts: {
          path: `${CONTAINER_CRYPTO_DIR}/peerOrganizations/${org.domain}/ca/ca.${org.domain}-cert.pem`,
        },
      },
    ]),
  );

/**
 * Fabric SDK connection profile for one organization's FabConnect. The SDK requires embedded
 * users for every organization it knows, but FabConnect only signs as its own organization.
 * Key order matters only for the written file, which is compared to decide on a restart.
 */
function connectionProfile(ownOrg: PeerOrg) {
  return {
    name: `lotus-${ownOrg.mspId}`,
    version: "1.0.0",
    client: clientSection(ownOrg),
    organizations: organizationsSection(),
    peers: peersSection(),
    orderers: orderersSection(),
    channels: channelsSection(),
    certificateAuthorities: certificateAuthoritiesSection(),
  };
}

const fabconnectConfig = {
  maxInFlight: 10,
  maxTXWaitTime: 60,
  sendConcurrency: 25,
  http: { port: 3000, localAddr: "0.0.0.0" },
  rpc: { configPath: "/config/ccp.json", useGatewayClient: false, useGatewayServer: false },
  receipts: {
    maxDocs: 10000,
    queryLimit: 100,
    retryInitialDelay: 1,
    retryTimeout: 30,
    leveldb: { path: "/data/receipts" },
  },
  events: { webhooksAllowPrivateIPs: true, leveldb: { path: "/data/events" } },
};

/** FireFly core: SQLite storage, and one Fabric plugin and one namespace per organization. */
function coreConfig() {
  return {
    log: { level: "info" },
    http: { address: "0.0.0.0", port: 5000, publicURL: FIREFLY_URL },
    admin: { enabled: false },
    spi: { enabled: false },
    metrics: { enabled: false },
    debug: { port: -1 },
    plugins: {
      database: [
        {
          name: "database0",
          type: "sqlite3",
          sqlite3: {
            url: "/data/firefly.sqlite?_busy_timeout=5000",
            migrations: { auto: true, directory: "/firefly/db/migrations/sqlite" },
          },
        },
      ],
      blockchain: ORGS.map((org) => ({
        name: `fabric-org${org.org}`,
        type: "fabric",
        fabric: {
          fabconnect: {
            url: `http://fabconnect-org${org.org}:3000`,
            channel: CHANNEL,
            signer: `Admin@${org.domain}`,
            topic: org.namespace,
            batchSize: 1,
            batchTimeout: "100ms",
          },
        },
      })),
    },
    namespaces: {
      default: ORGS[0]!.namespace,
      predefined: ORGS.map((org) => ({
        name: org.namespace,
        description: `LOTUS gateway for ${org.mspId}`,
        defaultKey: fireflyKey(org.mspId, userIdentity(org, "Admin").certificate),
        plugins: ["database0", `fabric-org${org.org}`],
        multiparty: { enabled: false },
      })),
    },
  };
}

/** FabConnect only reaches channels named in its connection profile. */
function servedChannels() {
  const extra = existsSync(EXTRA_CHANNELS_DIR) ? readdirSync(EXTRA_CHANNELS_DIR) : [];
  return [...CHANNELS.map(({ channel }) => channel), ...extra];
}

/** Writes FireFly and FabConnect configuration under network/.state/firefly/; true if any file changed. */
export function writeFireflyConfigs(): boolean {
  let changed = false;
  const writeIfChanged = (file: string, value: unknown) => {
    const text = JSON.stringify(value, null, 2) + "\n";
    if (existsSync(file) && readFileSync(file, "utf8") === text) return;
    writeFileSync(file, text);
    changed = true;
  };
  for (const org of ORGS) {
    const dir = join(FIREFLY_DIR, `org${org.org}`);
    mkdirSync(dir, { recursive: true });
    writeIfChanged(join(dir, "ccp.json"), connectionProfile(org));
    writeIfChanged(join(dir, "fabconnect.json"), fabconnectConfig);
  }
  writeIfChanged(join(FIREFLY_DIR, "core.json"), coreConfig());
  return changed;
}

/** Calls FireFly's REST API in one namespace: POST when there is a body, GET otherwise. */
async function fireflyRequest<T>(namespace: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${FIREFLY_URL}/api/v1/namespaces/${namespace}${path}`, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`FireFly ${path}: HTTP ${response.status} ${text}`);
  return JSON.parse(text) as T;
}

export const fireflyStatus = (namespace: string) =>
  fireflyRequest<{ namespace: { name: string } }>(namespace, "/status");

/**
 * Registers, in each namespace, the contract interface and its REST API (bound to the operational
 * channel) and one durable LotusCommitted listener per channel. Each is skipped if it exists.
 */
export async function registerFirefly(): Promise<string[]> {
  const interfaceRef = { name: CONTRACT_INTERFACE.name, version: CONTRACT_INTERFACE.version };
  const registered: string[] = [];
  for (const org of ORGS) {
    const namespace = org.namespace;
    await waitFor(`FireFly namespace ${namespace}`, 120, () => fireflyStatus(namespace));
    const interfaces = await fireflyRequest<unknown[]>(
      namespace,
      `/contracts/interfaces?name=${interfaceRef.name}&version=${interfaceRef.version}`,
    );
    if (!interfaces.length)
      await fireflyRequest(namespace, "/contracts/interfaces?confirm=true", CONTRACT_INTERFACE);
    const apis = await fireflyRequest<{ name: string }[]>(namespace, `/apis?name=${API_NAME}`);
    if (!apis.length)
      await fireflyRequest(namespace, "/apis?confirm=true", {
        name: API_NAME,
        interface: interfaceRef,
        location: { channel: CHANNEL, chaincode: CHAINCODE.name },
      });
    for (const { channel, listener } of CHANNELS) {
      await registerListener(namespace, channel, listener);
      registered.push(`${namespace}/${listener}`);
    }
  }
  return registered;
}

/** A listener that delivers every LotusCommitted chaincode event on a channel, from the first. */
async function registerListener(namespace: string, channel: string, listener: string) {
  const existing = await fireflyRequest<{ name: string }[]>(
    namespace,
    `/contracts/listeners?name=${listener}`,
  );
  if (existing.length) return;
  await fireflyRequest(namespace, "/contracts/listeners", {
    name: listener,
    topic: listener,
    interface: { name: CONTRACT_INTERFACE.name, version: CONTRACT_INTERFACE.version },
    eventPath: "LotusCommitted",
    location: { channel, chaincode: CHAINCODE.name },
    options: { firstEvent: "oldest" },
  });
}

/** Gives an extra channel its own LotusCommitted listener in every namespace. */
export async function registerChannelListeners(channel: string) {
  const listener = `${channel}-commits`;
  for (const org of ORGS) await registerListener(org.namespace, channel, listener);
  return listener;
}

/** FireFly client settings in the shape apps/api FireFlyClient consumes. */
export function writeFireflyClientConfig() {
  const config = {
    baseUrl: FIREFLY_URL,
    channel: CHANNEL,
    chaincode: CHAINCODE.name,
    namespaceByMsp: Object.fromEntries(ORGS.map((org) => [org.mspId, org.namespace])),
    namespaces: ORGS.map((org) => org.namespace),
    api: {
      name: API_NAME,
      interface: { name: CONTRACT_INTERFACE.name, version: CONTRACT_INTERFACE.version },
      swagger: ORGS.map(
        (org) => `${FIREFLY_URL}/api/v1/namespaces/${org.namespace}/apis/${API_NAME}/api`,
      ),
    },
    /** Listener for the operational channel; the API's activity feed should read only this one. */
    listener: { name: CHANNELS[0].listener, topic: CHANNELS[0].listener },
    smoke: { channel: CHANNELS[1].channel, listener: CHANNELS[1].listener },
  };
  writeFileSync(FIREFLY_CLIENT_FILE, JSON.stringify(config, null, 2) + "\n");
  return config;
}
