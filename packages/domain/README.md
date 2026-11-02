# @lotus/domain

The LOTUS business-rule engine. Every ledger backend runs the same code: the local SQLite ledger
in `apps/api` and the Fabric chaincode in `chaincode/`. It is pure and deterministic. It never
reads a clock or does network I/O, and all state goes through a `Repository`.

## Public API

```ts
import { execute, snapshot, publicFeed, DomainError, type Repository } from "@lotus/domain";
import { FIELD, topic, signal, canonical } from "@lotus/domain/crypto";
import { parseLotNumbers } from "@lotus/domain/fda";
```

| Export                                                                  | Purpose                                                                         |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `execute(repo, actor, command, payload, requestId, options)`            | Run one command atomically; returns its receipt                                 |
| `snapshot(repo, actor)`                                                 | Staff workspace view, listing only the prefixes the role may see                |
| `publicFeed(repo, { network, checkedAt })`                              | Public release: lots, recalls, leaves, roots (allow-listed fields only)         |
| `projectSnapshot(entities, actor)`, `projectPublicFeed(entities, opts)` | The same projections over an already-loaded entity map                          |
| `publicLot`, `regionalRelease`                                          | Single-lot public view; per-region recall counts with small-cell suppression    |
| `DomainError`                                                           | Rule violation with a stable `code`, plain-language `message` and HTTP `status` |
| `WorkingState`, `ROLES`, `COMMANDS`, entity types                       | Building blocks and types                                                       |

`options` is `{ now, network, signalThreshold, verificationKey }`. `now` is the transaction time
in Unix seconds, and the verification key comes from `@lotus/zk/artifacts`.

### Repository

```ts
interface Repository {
  get<T>(key: string): Promise<T | null>;
  put(key: string, value: unknown): Promise<void>;
  list<T>(prefix: string): Promise<Record<string, T>>; // keyed by full key
}
```

`execute` needs only `get` and `put`, and also accepts synchronous ones. Projections need `list`.
In Fabric, `list(prefix)` is `getStateByRange(prefix, prefix + "\uffff")`.

Key prefixes: `org: actor: lot: stock: shipment: permit: recall: receipt: report: document:
command: tree: root: leaf: pending: used: nullifier: adjustment:`.

## How it works

- **Atomic commands.** A command reads and writes through a `WorkingState`, which caches reads
  and stages writes. It flushes to the repository only after the handler succeeds, so a failing
  command, or any failing item of a `dispenseBatch`, leaves nothing behind. Requests are
  idempotent by `requestId`.
- **Custody and stock.** Every `(lot, organization)` pair has buckets: available, quarantine,
  inTransit, inbound, dispensed, returned, shrinkage. No bucket may go negative. A dispense
  is refused if the pharmacy's dispensed, returned and written-off units together would exceed
  what it accepted (stock closure).
- **Permits.** A prescriber records only `keccak256(permitSecret)`. Each fill needs the patient's
  secret, draws down the permit balance and binds the permit to that pharmacy.

### Commitments, nullifiers and trees

```
 patient device                      ledger (per lot)                     anonymous signal
 ──────────────                      ────────────────                     ────────────────
 secret ─┬─ nonce_i = P(secret, i)
         └─ commitment_i ──────────▶ dispense: writes pending:…  used:<commitment>
            = P(secret, nonce_i)                    │
                                     seal (named fills, in commitment order):
                                        frontier update → root_k
                                        writes leaf:…  root:…  deletes pending:…
                                                    │
             public feed (leaves, roots) ◀──────────┘
                     │
 recompute tree, path to leaf i ────────────────────────────────────▶ Groth16 proof
 nullifier = P(secret, topic(network, kind, scope))                    public: root, nullifier,
                                                                       topic, signal(kind, value)
                                        report / acknowledge ◀────────────────┘
                                        checks root:… exists and holds at least the
                                        anonymity floor, nullifier:… unused,
                                        snarkjs verify → writes nullifier:…
 P = Poseidon over BN254
```

- A **commitment** is an opaque leaf. It is recorded once (`used:`) and reveals neither the
  patient nor any link between two dispenses.
- A **tree segment** holds up to 2^16 leaves per lot. The ledger stores only the frontier
  (`tree:`) and records every root it produces (`root:lot:segment:root`). Patients recompute the
  full tree from the public leaves with `LotMerkleTree` from `@lotus/zk`.
- A **pending fill** (`pending:`) has a key of its own, so fills of one lot write nothing shared.
  `seal` folds named fills into the tree. It runs as the relay and can only add real fills.
- A **nullifier** is `Poseidon(secret, topic)`. The topic is fixed per recall (for
  acknowledgements) or per lot (for reports), so each patient can signal once per topic.
  Acknowledgements must use a root committed no later than the recall.

## Layout

```
src/
  index.ts            public exports
  execute.ts          execute(): idempotency, actor checks, dispatch, flush
  state.ts            Repository, CommandStore, WorkingState
  model.ts            roles, entity types, key prefixes
  errors.ts           DomainError, fail()
  validation.ts       payload validators
  keys.ts             ledger key builders, content hash
  stock.ts            stock buckets and the non-negative rule
  lookups.ts          lot/stock/document loaders that fail with domain errors
  segments.ts         incremental lot tree (frontier append)
  projections.ts      snapshot, publicFeed and their entity-map forms
  crypto.ts           FIELD, topic, signal, canonical  (@lotus/domain/crypto, browser-safe)
  fda.ts              openFDA helpers                 (@lotus/domain/fda)
  commands/
    organizations.ts  createOrganization, registerActor, revokeActor
    documents.ts      registerDocument
    lots.ts           registerLot
    custody.ts        ship, receive, shrinkage, quarantine
    permits.ts        issuePermit, transferPermit
    dispense.ts       dispense, dispenseBatch
    recalls.ts        recall
    signals.ts        acknowledge, report (proof verification)
```

## Test

```bash
npm test -w packages/domain        # node --test, against an in-memory Repository
npm run typecheck -w packages/domain
```

The signal tests generate real Groth16 proofs with the shipped artifacts, so they also check
that the circuit, the patient-side tree and the ledger's tree agree.
