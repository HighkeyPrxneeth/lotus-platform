import { X509Certificate } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  CHAINCODE,
  CHANNEL,
  CRYPTO_DIR,
  NETWORK_NAME,
  ORDERER,
  ORGS,
  RELAY_ID,
  STATE_DIR,
  USERS_PER_ORG,
  type PeerOrg,
} from "./settings.ts";

export const GATEWAY_FILE = join(STATE_DIR, "gateway.json");

/** One Fabric client identity, in the shape apps/api FabricLedger consumes. Paths are absolute. */
export interface GatewayIdentity {
  mspId: string;
  endpoint: string;
  peerHost: string;
  certificate: string;
  privateKey: string;
  tlsCertificate: string;
}

export interface GatewayConfig {
  network: string;
  channel: string;
  chaincode: string;
  publicReader: { id: string; role: "operator"; orgId: null };
  identities: Record<string, GatewayIdentity>;
  identityPool: GatewayIdentity[];
  peers: {
    name: string;
    mspId: string;
    endpoint: string;
    peerHost: string;
    tlsCertificate: string;
    healthUrl: string;
  }[];
  orderer: { name: string; healthUrl: string };
}

const onlyFile = (dir: string) => {
  const [file] = readdirSync(dir);
  if (!file) throw new Error(`No file in ${dir}; regenerate crypto with npm run network:reset.`);
  return join(dir, file);
};

const peerTlsCa = (org: PeerOrg) =>
  join(CRYPTO_DIR, "peerOrganizations", org.domain, "peers", org.peer, "tls", "ca.crt");

/** A cryptogen user, e.g. `Admin` or `User3`, of the given organization. */
export function userIdentity(org: PeerOrg, user: string): GatewayIdentity {
  const msp = join(
    CRYPTO_DIR,
    "peerOrganizations",
    org.domain,
    "users",
    `${user}@${org.domain}`,
    "msp",
  );
  return {
    mspId: org.mspId,
    endpoint: `localhost:${org.port}`,
    peerHost: org.peer,
    certificate: onlyFile(join(msp, "signcerts")),
    privateKey: onlyFile(join(msp, "keystore")),
    tlsCertificate: peerTlsCa(org),
  };
}

/** Fabric's ClientIdentity.getID() for a certificate: `x509::/C=../CN=..::/C=../CN=..`. */
export function identityId(certificatePath: string): string {
  const cert = new X509Certificate(readFileSync(certificatePath));
  const dn = (name: string) =>
    name
      .split("\n")
      .filter(Boolean)
      .map((part) => `/${part}`)
      .join("");
  return `x509::${dn(cert.subject)}::${dn(cert.issuer)}`;
}

export function readGatewayConfig(): GatewayConfig | null {
  return existsSync(GATEWAY_FILE) ? JSON.parse(readFileSync(GATEWAY_FILE, "utf8")) : null;
}

/**
 * Writes gateway.json. Identities already in the file are kept: the API appends every staff
 * identity it enrolls on-chain, and losing those mappings would orphan the enrolled certificates.
 */
export function writeGatewayConfig(operatorId: string): GatewayConfig {
  const existing = readGatewayConfig();
  const [org1, org2] = ORGS as [PeerOrg, PeerOrg];
  const identityPool: GatewayIdentity[] = [];
  // Org1 User1 is reserved for the anonymous relay.
  for (let n = 2; n <= USERS_PER_ORG; n++) identityPool.push(userIdentity(org1, `User${n}`));
  for (let n = 1; n <= USERS_PER_ORG; n++) identityPool.push(userIdentity(org2, `User${n}`));
  const config: GatewayConfig = {
    network: NETWORK_NAME,
    channel: CHANNEL,
    chaincode: CHAINCODE.name,
    publicReader: { id: operatorId, role: "operator", orgId: null },
    identities: {
      [operatorId]: userIdentity(org1, "Admin"),
      [RELAY_ID]: userIdentity(org1, "User1"),
      ...existing?.identities,
    },
    identityPool,
    peers: ORGS.map((org) => ({
      name: org.peer,
      mspId: org.mspId,
      endpoint: `localhost:${org.port}`,
      peerHost: org.peer,
      tlsCertificate: peerTlsCa(org),
      healthUrl: `http://127.0.0.1:${org.operationsPort}/healthz`,
    })),
    orderer: {
      name: ORDERER.host,
      healthUrl: `http://127.0.0.1:${ORDERER.operationsPort}/healthz`,
    },
  };
  writeFileSync(GATEWAY_FILE, JSON.stringify(config, null, 2) + "\n", { mode: 0o600 });
  return config;
}
