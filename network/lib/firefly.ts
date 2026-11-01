import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { waitFor } from "./docker.ts";
import { identityId, userIdentity } from "./identities.ts";
import {
  CHAINCODE,
  CHANNEL,
  CHANNELS,
  EXTRA_CHANNELS_DIR,
  CRYPTO_DIR,
  FIREFLY_PORT,
  NETWORK_DIR,
  ORDERER,
  ORGS,
  STATE_DIR,
  type PeerOrg,
} from "./settings.ts";

export const FIREFLY_DIR = join(STATE_DIR, "firefly");
export const FIREFLY_CLIENT_FILE = join(STATE_DIR, "firefly.json");
export const FIREFLY_URL = `http://127.0.0.1:${FIREFLY_PORT}`;
const INTERFACE = JSON.parse(readFileSync(join(NETWORK_DIR, "firefly", "lotus.ffi.json"), "utf8"));
const API_NAME = "lotus";

/** Crypto material as mounted inside the FabConnect containers. */
const CRYPTO = "/state/crypto";
const peerTlsCa = (org: PeerOrg) =>
  `${CRYPTO}/peerOrganizations/${org.domain}/peers/${org.peer}/tls/ca.crt`;

/**
 * FireFly signing key for a certificate: `<MSP>::x509::<subject>::<issuer>`. FireFly passes the
 * subject's CN to FabConnect, which signs with the matching user from its connection profile.
 */
export const fireflyKey = (mspId: string, certificate: string) =>
  `${mspId}::${identityId(certificate)}`;

/** Embedded cryptogen users of an organization, keyed by `User1@org1.example.com` etc. */
function embeddedUsers(org: PeerOrg) {
  const usersDir = join(CRYPTO_DIR, "peerOrganizations", org.domain, "users");
  return Object.fromEntries(
    readdirSync(usersDir).map((name) => {
      const msp = join(usersDir, name, "msp");
      const inContainer = (dir: string) =>
        `${CRYPTO}/peerOrganizations/${org.domain}/users/${name}/msp/${dir}/${readdirSync(join(msp, dir))[0]}`;
      return [
        name,
        { key: { path: inContainer("keystore") }, cert: { path: inContainer("signcerts") } },
      ];
    }),
  );
}

/**
 * Fabric SDK connection profile for one organization's FabConnect. The SDK requires embedded
 * users for every organization it knows, but FabConnect only signs as its own organization.
 */
function connectionProfile(own: PeerOrg) {
  const peers = Object.fromEntries(
    ORGS.map((org) => [
      org.peer,
      {
        url: `grpcs://${org.peer}:${org.port}`,
        tlsCACerts: { path: peerTlsCa(org) },
        grpcOptions: { "ssl-target-name-override": org.peer },
      },
    ]),
  );
  return {
    name: `lotus-${own.mspId}`,
    version: "1.0.0",
    client: {
      organization: own.mspId,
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
    },
    organizations: Object.fromEntries(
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
    ),
    peers,
    orderers: {
      [ORDERER.host]: {
        url: `grpcs://${ORDERER.host}:${ORDERER.port}`,
        tlsCACerts: {
          path: `${CRYPTO}/ordererOrganizations/example.com/orderers/${ORDERER.host}/tls/ca.crt`,
        },
        grpcOptions: { "ssl-target-name-override": ORDERER.host },
      },
    },
    channels: Object.fromEntries(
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
    ),
    certificateAuthorities: Object.fromEntries(
      ORGS.map((org) => [
        `ca.${org.domain}`,
        {
          url: `https://ca.${org.domain}:7054`,
          caName: `ca.${org.domain}`,
          tlsCACerts: {
            path: `${CRYPTO}/peerOrganizations/${org.domain}/ca/ca.${org.domain}-cert.pem`,
          },
        },
      ]),
    ),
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
  const write = (file: string, value: unknown) => {
    const text = JSON.stringify(value, null, 2) + "\n";
    if (existsSync(file) && readFileSync(file, "utf8") === text) return;
    writeFileSync(file, text);
    changed = true;
  };
  for (const org of ORGS) {
    const dir = join(FIREFLY_DIR, `org${org.org}`);
    mkdirSync(dir, { recursive: true });
    write(join(dir, "ccp.json"), connectionProfile(org));
    write(join(dir, "fabconnect.json"), fabconnectConfig);
  }
  write(join(FIREFLY_DIR, "core.json"), coreConfig());
  return changed;
}

async function request<T>(namespace: string, path: string, body?: unknown): Promise<T> {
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
  request<{ namespace: { name: string } }>(namespace, "/status");

/**
 * Registers, in each namespace, the contract interface and its REST API (bound to the operational
 * channel) and one durable LotusCommitted listener per channel.
 */
export async function registerFirefly(): Promise<string[]> {
  const ref = { name: INTERFACE.name, version: INTERFACE.version };
  const registered: string[] = [];
  for (const org of ORGS) {
    const ns = org.namespace;
    await waitFor(`FireFly namespace ${ns}`, 120, () => fireflyStatus(ns));
    const interfaces = await request<unknown[]>(
      ns,
      `/contracts/interfaces?name=${ref.name}&version=${ref.version}`,
    );
    if (!interfaces.length) await request(ns, "/contracts/interfaces?confirm=true", INTERFACE);
    const apis = await request<{ name: string }[]>(ns, `/apis?name=${API_NAME}`);
    if (!apis.length)
      await request(ns, "/apis?confirm=true", {
        name: API_NAME,
        interface: ref,
        location: { channel: CHANNEL, chaincode: CHAINCODE.name },
      });
    for (const { channel, listener } of CHANNELS) {
      await registerListener(ns, channel, listener);
      registered.push(`${ns}/${listener}`);
    }
  }
  return registered;
}

async function registerListener(namespace: string, channel: string, listener: string) {
  const existing = await request<{ name: string }[]>(
    namespace,
    `/contracts/listeners?name=${listener}`,
  );
  if (existing.length) return;
  await request(namespace, "/contracts/listeners", {
    name: listener,
    topic: listener,
    interface: { name: INTERFACE.name, version: INTERFACE.version },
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
      interface: { name: INTERFACE.name, version: INTERFACE.version },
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
