# LOTUS network

The LOTUS ledger network runs entirely in Docker: a Hyperledger Fabric 3.1 channel with two
endorsing organizations, the LOTUS contract as a chaincode service, Hyperledger FireFly in
gateway mode, and a private IPFS Kubo node. One command brings it up, and every published port
binds to `127.0.0.1`.

```
 host, 127.0.0.1 only
 ─────────────────────────────────────────────────────────────────────────────────────────
   apps/api, test:fabric
     │ Fabric Gateway (gRPC + TLS)        │ FireFly REST                 │ IPFS RPC
     │ :7051 (Org1)  :9051 (Org2)         │ :5200                        │ :15001
 ════╪════════════════════════════════════╪══════════════════════════════╪══ docker network "lotus"
     │                                    ▼                              ▼
     │                        ┌──────────────────────────┐      ┌──────────────────────┐
     │                        │ firefly (gateway mode)   │      │ ipfs  (Kubo, offline │
     │                        │ ns lotus-org1, lotus-org2│      │ no swarm, no peers)  │
     │                        └─────┬──────────────┬─────┘      └──────────────────────┘
     │                              ▼              ▼
     │                     fabconnect-org1   fabconnect-org2   (sign as cryptogen users)
     │                              │              │
     ▼                              ▼              ▼
 ┌──────────────────────────────┐        ┌──────────────────────────────┐
 │ Org1MSP · care & safety      │ gossip │ Org2MSP · supply             │
 │ peer0.org1.example.com:7051  │◀──────▶│ peer0.org2.example.com:9051  │
 │ pharmacy, prescriber,        │        │ manufacturer, distributor    │
 │ regulator, relay, operator   │        │                              │
 └───────┬──────────────┬───────┘        └───────┬──────────────┬───────┘
         │ chaincode    │ blocks / txs           │ chaincode    │ blocks / txs
         ▼              ▼                        ▼              ▼
 ┌──────────────────────────────┐        ┌──────────────────────────────┐
 │ lotus-chaincode:9999 (CCaaS) │        │ orderer.example.com:7050     │
 │ Node 22 + @lotus/domain      │        │ Raft, osnadmin :7053         │
 └──────────────────────────────┘        └──────────────────────────────┘

 Channels: lotus-operations (application ledger), lotus-smoke (end-to-end tests only),
           plus any added with network:channel for demos and browser tests
 Chaincode lotus 1.0, sequence 1, endorsement AND('Org1MSP.peer','Org2MSP.peer')
```

## Commands

| Command                             | What it does                                                                                                             |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `npm run network:up`                | Build images, create or reuse all state, start everything, print the status                                              |
| `npm run network:status`            | Table of containers, channel height, chaincode definition, FireFly and IPFS                                              |
| `npm run network:down`              | Stop and remove the containers; ledger volumes and `network/.state/` are kept                                            |
| `npm run network:reset`             | Remove the containers, their Docker volumes and `network/.state/`                                                        |
| `npm run network:channel -- <name>` | Add an empty channel with chaincode, FireFly listeners and its own connection files in `network/.state/channels/<name>/` |
| `npm run test:fabric`               | Smoke tests on `lotus-smoke`, then the API's integration tests on a new channel of their own                             |
| `npm run start:fabric`              | Start the API against this network; it reads `gateway.json` and `firefly.json` from `network/.state/` by default         |

Add `-- --verbose` to `up` to stream Docker and Fabric CLI output. `up` is idempotent: every step
checks what already exists (crypto, genesis blocks, channel membership, installed package,
approvals, commit, bootstrap, FireFly registrations) and skips it. Rerunning `up` after editing
`chaincode/src` builds a fresh chaincode image and restarts only that container; the chaincode
definition does not change, because a chaincode-as-a-service package holds only an address.

A cold `up` (images already pulled, nothing else cached) takes about a minute on a laptop; a warm
rerun takes a few seconds.

## Ports (all on 127.0.0.1)

| Port  | Service                                              |
| ----- | ---------------------------------------------------- |
| 7050  | Orderer (TLS)                                        |
| 7053  | Orderer channel participation admin API (mutual TLS) |
| 7051  | peer0.org1.example.com (TLS, Fabric Gateway)         |
| 9051  | peer0.org2.example.com (TLS, Fabric Gateway)         |
| 9443  | Orderer operations (`/healthz`, metrics)             |
| 9444  | peer0.org1 operations                                |
| 9445  | peer0.org2 operations                                |
| 5200  | FireFly API and UI (`/api`, `/ui`)                   |
| 15001 | IPFS Kubo RPC                                        |
| 15080 | IPFS Kubo gateway                                    |

The chaincode service (9999) and FabConnect (3000) are reachable only inside the Docker network.

## Images

| Image                                            | Role                                                                                                            |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `hyperledger/fabric-orderer:3.1.5`               | Raft orderer                                                                                                    |
| `hyperledger/fabric-peer:3.1.5`                  | Peers, with the built-in CCaaS builder                                                                          |
| `lotus/fabric-tools:3.1.5` (built)               | `fabric-peer:3.1.5` plus `cryptogen`, `configtxgen`, `osnadmin` from the checksum-verified Fabric 3.1.5 release |
| `lotus/chaincode:latest` (built)                 | `chaincode/Dockerfile`, `node:22.23.4-alpine3.24`                                                               |
| `ghcr.io/hyperledger-firefly/firefly:v1.5.0`     | FireFly core                                                                                                    |
| `ghcr.io/hyperledger-firefly/fabconnect:v0.10.0` | FireFly Fabric connector, one per org                                                                           |
| `ipfs/kubo:v0.43.1`                              | Private document store                                                                                          |

Fabric 3.x publishes no tools image, which is why `fabric/tools.Dockerfile` exists.

## How `up` works

1. Builds `lotus/fabric-tools` and starts it as the `tools` container; it runs every Fabric CLI
   command, writing into `network/.state` as the invoking user.
2. `cryptogen generate` from `fabric/cryptogen.yaml`: one orderer, one peer per org, and 16 client
   users per org.
3. `configtxgen -profile LotusChannel` from `fabric/configtx.yaml` for each channel. There is no
   system channel: `osnadmin channel join` adds the orderer to each channel, then each peer joins.
4. Packages the chaincode as a service (`connection.json` → `lotus-chaincode:9999`), installs it on
   both peers, approves it for both orgs, commits it, and starts the chaincode container with the
   package ID in `.state/chaincode/chaincode.env`.
5. As `Admin@org1`, invokes `Bootstrap(network, operatorId)` and enrolls the anonymous relay
   certificate (`User1@org1`) on each channel, then waits until the peers know each other through
   gossip (the `gossip_membership_total_peers_known` metric), which Gateway discovery needs to find
   an Org2 endorser.
6. Writes `.state/gateway.json`, the FireFly and FabConnect configuration, starts them, registers
   the `lotus` contract interface, its REST API and one `LotusCommitted` listener per channel in
   each namespace, then writes `.state/firefly.json` and `.state/api.env`.

## Connection files (`network/.state/`, gitignored)

- `gateway.json` (read by `FabricLedger`): `network`, `channel`, `chaincode`, `publicReader`
  (the operator), `identities` (actor ID → `{mspId, endpoint, peerHost, certificate, privateKey,
tlsCertificate}` with absolute paths), `identityPool` (unassigned Org1 `User2..16` and Org2
  `User1..16` for staff invitations), `peers` and `orderer` (health URLs). The API appends each
  identity it enrolls; `up` keeps those entries.
- `firefly.json` (read by `FireFlyClient`): `baseUrl`, `channel`, `chaincode`, `namespaceByMsp`,
  plus `namespaces`, `api`, `listener` (the operational channel's listener) and `smoke`.
- `api.env`: `LOTUS_LEDGER`, `LOTUS_FABRIC_CONFIG`, `LOTUS_FIREFLY_CONFIG`, `LOTUS_IPFS_API`, for
  starting the API by hand with other settings. No script reads it: `npm run start:fabric` already
  defaults to these paths.

The operator actor ID defaults to `lotus-operator` (override with `LOTUS_OPERATOR_ID` before the
first `up`). The API's first-run setup claims that ID for the first operator account.

## Tests

`npm run test:fabric` runs `test/smoke.test.ts` against the running network, then the API's
integration tests on a channel it adds for them. The smoke test checks the
connection files, then runs a full scenario on the `lotus-smoke` channel through the Fabric
Gateway (custody, permit with transient secret, dispense, recall, a Groth16 acknowledgement
verified in the chaincode, nullifier replay), commits through FireFly with Org2 signing and waits
for the `LotusCommitted` event, queries FireFly's registered API on `lotus-operations`, and round
trips a file through IPFS. Nothing is written to `lotus-operations`.

The contract's unit tests need no network: `npm test -w chaincode`.

## Troubleshooting

- **`Docker is not reachable`**: start the daemon (`systemctl start docker`) and check that your
  user can run `docker ps`.
- **A port is already in use**: `ss -ltnp | grep <port>` shows the owner. All ports are listed
  above.
- **Something is unhealthy**: `npm run network:status`, then
  `docker compose -f network/compose.yaml logs <service>` (services: `orderer`, `peer0-org1`,
  `peer0-org2`, `chaincode`, `ipfs`, `fabconnect-org1`, `fabconnect-org2`, `firefly`, `tools`).
- **`up` fails half way**: rerun it; finished steps are skipped. Use `--verbose` to see the
  failing command's output as it runs.
- **Chaincode errors after editing `chaincode/src`**: rerun `npm run network:up` to build a fresh
  image, or check `docker compose -f network/compose.yaml logs chaincode`.
- **FireFly namespace stays "initializing"**: FireFly waits for FabConnect, which needs both
  peers. Check the `fabconnect-org*` logs.
- **Start from scratch**: `npm run network:reset && npm run network:up`. This deletes the ledger,
  the certificates and every identity the API enrolled; delete the API's data directory too.
