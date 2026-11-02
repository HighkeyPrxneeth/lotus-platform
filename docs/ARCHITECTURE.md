# LOTUS architecture

LOTUS traces medicine lots from manufacturer to pharmacy on a permissioned ledger, and tells patients
about recalls without anyone holding a list of which patient received which lot. This document
explains how the parts fit together and why they were chosen. Each package's README covers its own
internals.

## The core idea

Traditional traceability has to choose: record who received a lot and build a sensitive registry,
or record nothing and lose the patient at the pharmacy counter. LOTUS records something in between:
an opaque commitment that only the patient's device can recognize.

| Step      | What happens                                                                                                          | Who learns what                                                       |
| --------- | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Prescribe | A prescriber issues a permit for a product, quantity and expiry                                                       | The ledger stores `keccak256(permitSecret)` and no patient identifier |
| Dispense  | The patient's device derives a fresh commitment; the pharmacy records it, and a seal adds it to the lot's Merkle tree | The ledger learns that a lot unit was dispensed, not to whom          |
| Recall    | A regulator recalls a lot on the ledger                                                                               | Everyone, publicly                                                    |
| Match     | The patient's device downloads all commitments and recomputes its own                                                 | Nobody: nothing is sent                                               |
| Respond   | The device proves membership in the lot's tree with a Groth16 proof, through a relay                                  | The regulator learns that some recipient responded, not which         |

## Components

```
 Browser                          API (Express)                     Docker network
 ───────                          ─────────────                     ──────────────
 Staff console ──── session ────▶ auth, commands, documents ──┬──▶ FireFly ──▶ FabConnect ─┐
 Patient PWA ──── no session ───▶ anonymous relay, public feed │                            ▼
 Guardian vault                   live ledger stream (SSE)     ├──▶ Fabric Gateway ──▶ peers + chaincode
 Public verify                    SQLite (staff, sealed files) └──▶ IPFS (ciphertext only)   + orderer
```

| Path              | Role                                                                               |
| ----------------- | ---------------------------------------------------------------------------------- |
| `packages/domain` | Every business rule, as one engine with no I/O beyond a `Repository` interface     |
| `packages/zk`     | The Circom circuit, proving artifacts, Merkle trees, commitments and Shamir shares |
| `chaincode`       | A thin Fabric contract that runs the domain engine                                 |
| `apps/api`        | Sessions, documents, the anonymous relay and the two ledger adapters               |
| `apps/web`        | Staff console, patient PWA, guardian vault, public verification and design system  |
| `network`         | Compose file and lifecycle CLI for the whole Fabric stack                          |

### One rule engine, two ledgers

`packages/domain` exposes `execute(repository, actor, command, payload, requestId, options)`, where a
repository only offers `get`, `put` and `list(prefix)`. The chaincode implements that interface over
Fabric world state, and the API implements it over SQLite. A rule therefore can't behave differently
in tests and on the ledger, and `npm run dev` needs no Docker. Fabric is chosen explicitly and never
falls back to SQLite.

## Ledger design

- **Fabric 3.1 with Raft.** The endorsement policy is `AND('Org1MSP.peer','Org2MSP.peer')`, so the
  care and safety organization (Org1) and the supply organization (Org2) must both endorse every
  transaction. Neither can rewrite history alone.
- **Chaincode as a service.** The contract runs as its own container, which keeps development and
  verification-key handling simple.
- **Idempotent commands.** Every command carries a request id, and the ledger stores its result, so
  a retry after a lost connection returns the first result instead of recording twice.
- **Read conflicts.** Fabric invalidates a transaction whose read set changed before it was
  committed. The API resubmits these commands with jitter, because an invalidated transaction wrote
  nothing. Fills of one lot share no key, so they can't conflict across pharmacies; the
  [benchmarks](benchmarks/README.md) measure this.
- **Two-phase accumulation.** A lot's tree is a single key, so updating it on every fill would limit
  a lot to about one fill per block. A fill writes only its own `pending:` record instead, and the
  API's sealer folds pending fills into the tree every 2 seconds. The seal names its fills and reads
  them by key, because a range scan is repeated at validation and would fail whenever a fill arrived
  meanwhile. Sealing a fill twice is harmless, and fills enter in commitment order, so a leaf's
  position doesn't reveal when it was dispensed. A phone can match a pending fill straight away, but
  can't prove against it until it is sealed.

### Keys

| Prefix                        | Holds                                                 | Visibility                                      |
| ----------------------------- | ----------------------------------------------------- | ----------------------------------------------- |
| `org:`, `actor:`              | Organizations and staff actors                        | Restricted, public fields by projection         |
| `lot:`, `stock:`, `shipment:` | Lots, per-organization stock buckets, custody         | Lots public, the rest restricted to the parties |
| `permit:`                     | Permit balance and a keccak-256 hash of its secret    | The prescriber and pharmacies                   |
| `pending:`                    | Fills waiting to be sealed                            | Public                                          |
| `tree:`, `root:`, `leaf:`     | A lot's Merkle frontier, committed roots, commitments | Roots and leaves public                         |
| `used:`                       | Spent one-time commitments                            | Internal                                        |
| `recall:`, `report:`          | Recalls, and side-effect signals                      | Recalls public, reports restricted              |

Public reads go through allow-listed projections in `packages/domain/src/projections.ts`, which copy
fields by name. A new field stays private unless someone adds it to a list.

## Privacy mechanisms

### Commitments

A vault holds one long-lived patient secret `s`. The commitment for fill number `i` is
`Poseidon(s, Poseidon(s, i))`. Commitments are unlinkable to each other and to the patient, and a
device that holds `s` can recompute all of its own by walking `i` from zero. That is what makes
local matching possible, and why a recovered vault finds its old fills again.

### Membership proofs

`packages/zk/circuits/lotus_membership.circom` proves, in zero knowledge:

1. The prover knows a secret whose commitment is a leaf under a committed root.
2. `nullifierHash = Poseidon(secret, externalNullifier)`, so each patient can signal once per topic.
3. `signalHash` is bound to the proof, so the relay can't change the content.

Public inputs are `[root, nullifierHash, externalNullifier, signalHash]`. The external nullifier is
`topic(network, kind, recall id or lot id)`. Trees are lean incremental Merkle trees with up to 2^16
leaves per segment. The chaincode verifies each proof with `snarkjs` and stores the nullifier.

A recall blocks further dispensing, so nobody can join a lot's tree afterwards and pose as a
recipient. A fill racing the recall read the lot before it changed, so it fails validation. Seals
that land after a recall only add fills it already covers.

The chaincode refuses any proof against a root holding fewer than five records, so a proof always
hides its sender among at least that many records. See the
[threat model](THREAT_MODEL.md#small-lots-give-small-anonymity-sets) for what the floor doesn't cover.

### The anonymous relay

Patients have no sessions. The relay signs ledger transactions as a single `anonymous-relay`
identity, so the ledger can't tell senders apart. The relay does see network metadata, which the
[threat model](THREAT_MODEL.md) discusses.

### Credentials

Permit secrets reach the chaincode as Fabric transient data, so they are never written to a block.
Commands that carry them go through the Fabric Gateway directly, while all others go through FireFly,
because FireFly stores its operation history.

### Documents

Files are sealed with AES-256-GCM before they leave the API, and IPFS only receives ciphertext. The
ledger stores the plaintext digest, the ciphertext digest and the CID. The browser re-hashes each
download and refuses a file that doesn't match.

### Regional statistics

`regionalRelease` suppresses any cell under five and suppresses a second cell when one hidden cell
could otherwise be recovered by subtraction.

## Recovery

The patient secret is split 2-of-3 with Shamir sharing and held by guardians, in their own browser
vaults. An encrypted backup holds prescriptions and receipts. Restoring needs two shares and the
backup. Fills made after the backup are rediscovered from the secret, so recall alerts keep working.

## Consistency of what users see

The interface never shows success before the ledger commits. `useCommand` confirms only in
`onSuccess`, keeps one request id across retries, and turns API errors into plain language. The
staff console follows the ledger through a server-sent event stream that FireFly or the Gateway
feeds.

## Running modes

| Command                | Ledger       | Purpose                                 |
| ---------------------- | ------------ | --------------------------------------- |
| `npm run dev`          | Local SQLite | Development with hot reload             |
| `npm start`            | Local SQLite | A built app without Docker              |
| `npm run demo`         | Either       | A seeded network for showing the system |
| `npm run sandbox`      | Local SQLite | The recall replay lab                   |
| `npm run start:fabric` | Fabric       | The operational channel                 |

`npm run demo:refill` adds a lot and prescription to a running demo. `npm run demo:phone` opens it to
a phone over Tailscale Serve, which only reaches devices on your tailnet.

`npm run network:channel -- <name>` adds an empty channel to the running network. Demos and browser
tests each take one, so they never touch `lotus-operations`.

## Limits of this deployment

This is a single-host network. All organizations share one machine, identities come from `cryptogen`,
Raft runs one orderer, and the Groth16 setup is a local ceremony. A real consortium needs
independently operated organizations, managed keys, several orderers and a public multi-party setup.
