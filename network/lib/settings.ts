// The fixed shape of the development network: folders, channel and chaincode names, the two peer
// organizations and every port. Ports are host ports on 127.0.0.1. These values must agree with
// compose.yaml and the files in fabric/.
import { fileURLToPath } from "node:url";
import { join } from "node:path";

export const NETWORK_DIR = fileURLToPath(new URL("..", import.meta.url));
export const STATE_DIR = join(NETWORK_DIR, ".state");
export const CRYPTO_DIR = join(STATE_DIR, "crypto");
export const COMPOSE_FILE = join(NETWORK_DIR, "compose.yaml");

/** The operational channel the API and FireFly use. */
export const CHANNEL = "lotus-operations";
export const NETWORK_NAME = "lotus-fabric";

/**
 * A second channel served by the same chaincode, so `npm run test:fabric` can run full business
 * scenarios without leaving organizations, lots or receipts on the operational ledger.
 */
export const SMOKE_CHANNEL = "lotus-smoke";
const SMOKE_NETWORK_NAME = "lotus-fabric-smoke";

/** Each channel's Bootstrap network name and the FireFly listener for its LotusCommitted events. */
export const CHANNELS = [
  { channel: CHANNEL, network: NETWORK_NAME, listener: "lotus-commits" },
  { channel: SMOKE_CHANNEL, network: SMOKE_NETWORK_NAME, listener: "lotus-smoke-commits" },
] as const;

/** Connection files of the channels `npm run network:channel` adds, one folder per channel. */
export const EXTRA_CHANNELS_DIR = join(STATE_DIR, "channels");

/**
 * The chaincode (Fabric's name for a smart contract) and its definition. `address` is where peers
 * reach the chaincode container; the policy says a transaction needs both organizations' peers to
 * endorse (run and sign) it.
 */
export const CHAINCODE = {
  name: "lotus",
  label: "lotus_1.0",
  version: "1.0",
  sequence: 1,
  address: "lotus-chaincode:9999",
  policy: "AND('Org1MSP.peer','Org2MSP.peer')",
} as const;

/** The operator actor bound to Admin@org1; first-run setup in the API claims this ID. */
export const DEFAULT_OPERATOR_ID = "lotus-operator";
/** The actor that submits patients' anonymous answers, so no patient signs anything. */
export const RELAY_ID = "anonymous-relay";

/**
 * One peer organization. `mspId` names its MSP (membership service provider: the certificates that
 * say who belongs to it), `namespace` is its FireFly namespace and `roles` the LOTUS roles whose
 * staff get its certificates.
 */
export interface PeerOrg {
  org: 1 | 2;
  mspId: "Org1MSP" | "Org2MSP";
  domain: string;
  peer: string;
  service: string;
  port: number;
  operationsPort: number;
  namespace: string;
  roles: string[];
}

/**
 * The crypto folder as seen inside the tools container, where network/.state is mounted at /state.
 */
export const CONTAINER_CRYPTO_DIR = "/state/crypto";

/** The TLS root certificate of an organization's peer, inside the tools container. */
export const peerTlsCa = (org: PeerOrg) =>
  `${CONTAINER_CRYPTO_DIR}/peerOrganizations/${org.domain}/peers/${org.peer}/tls/ca.crt`;

export const ORGS: PeerOrg[] = [
  {
    org: 1,
    mspId: "Org1MSP",
    domain: "org1.example.com",
    peer: "peer0.org1.example.com",
    service: "peer0-org1",
    port: 7051,
    operationsPort: 9444,
    namespace: "lotus-org1",
    roles: ["pharmacy", "prescriber", "regulator", "relay", "operator", "auditor"],
  },
  {
    org: 2,
    mspId: "Org2MSP",
    domain: "org2.example.com",
    peer: "peer0.org2.example.com",
    service: "peer0-org2",
    port: 9051,
    operationsPort: 9445,
    namespace: "lotus-org2",
    roles: ["manufacturer", "distributor"],
  },
];

export const ORDERER = {
  host: "orderer.example.com",
  port: 7050,
  adminPort: 7053,
  operationsPort: 9443,
};

/** Users per organization in fabric/cryptogen.yaml. */
export const USERS_PER_ORG = 16;

export const FIREFLY_PORT = 5200;
export const IPFS_API = "http://127.0.0.1:15001";

/** The compose services that must be running for the network to be healthy. */
export const SERVICES = [
  "orderer",
  "peer0-org1",
  "peer0-org2",
  "chaincode",
  "ipfs",
  "fabconnect-org1",
  "fabconnect-org2",
  "firefly",
] as const;
