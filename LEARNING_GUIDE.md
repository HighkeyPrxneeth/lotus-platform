# Learning guide

This guide is for reading the LOTUS code and understanding it deeply. It does not repeat the report
([docs/REPORT.md](docs/REPORT.md)), which explains the ideas and the evaluation. It shows where those
ideas live in the code, in what order to read the files, and how one real action travels through
every layer. Unfamiliar words are explained in the [glossary](#5-glossary) at the end.

Contents:

1. [The big picture](#1-the-big-picture)
2. [Six ideas to know before reading](#2-six-ideas-to-know-before-reading)
3. [Reading order](#3-reading-order)
4. [One journey: dispensing at the pharmacy counter](#4-one-journey-dispensing-at-the-pharmacy-counter)
5. [Glossary](#5-glossary)
6. [How the code is written](#6-how-the-code-is-written)
7. [Running and testing](#7-running-and-testing)

## 1. The big picture

### What the app does

LOTUS tracks medicine lots (batches) from the factory to the pharmacy on a shared ledger, and makes
recalls reach the right patients without anyone learning who those patients are.

- A **manufacturer** registers a lot and ships it. A **distributor** accepts it and ships it on. A
  **pharmacy** accepts it. Every handover needs both sides (one ships, the other accepts), so the
  ledger always knows who holds what.
- A **prescriber** issues a permit (a digital prescription) that holds a secret only the patient's
  phone knows.
- At the counter the **pharmacy** scans the patient's one-time code and the shelf pack. The ledger
  records the fill with an opaque number (a commitment) instead of the patient's name.
- When a **regulator** (safety authority) recalls a lot, the recall goes on a public bulletin. Each
  patient's own browser checks whether any of its commitments belong to that lot. Nothing about the
  patient is sent anywhere to do this.
- An affected patient can acknowledge a recall, and any patient can report a side effect about a
  lot they received. Both are anonymous: the patient attaches a zero-knowledge proof that says "one
  of this lot's fills was mine" without saying which one. Enough reports on one lot raise a safety
  signal for the regulator.
- An **operator** runs the network (approves organizations, invites staff); an **auditor** reads
  the journal of everything that happened. **Guardians** each hold one piece of a patient's secret;
  two pieces plus the patient's encrypted backup file restore the vault on a new phone.

### The parts

```
 Browser (apps/web)                       Server (apps/api)                    Ledger
 ┌──────────────────────────┐   HTTP     ┌──────────────────────────┐        ┌──────────────────────┐
 │ Staff console  /console   │──────────▶│ Express routes /api/...   │──run──▶│ LocalLedger (SQLite)  │
 │ Patient app    /patient   │  JSON +   │ sessions, CSRF, documents │        │   or                  │
 │ Guardian app   /guardian  │  cookies  │ anonymous relay, sealer   │        │ FabricLedger ──▶ Fabric│
 │ Pack check     /verify    │◀──────────│ live stream (SSE)         │        │   chaincode (Lotus)   │
 └──────────────────────────┘            └──────────────────────────┘        └──────────┬───────────┘
              │                                                                          │
              │ patient secrets, proofs (packages/zk)            both run the same rules ▼
              ▼                                                          packages/domain (execute)
   encrypted vault in the browser (IndexedDB)
```

| Folder                                             | What it is                                                                                                                                                              |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [packages/domain](packages/domain)                 | Every business rule: who may do what, stock arithmetic, recalls, signals. Pure TypeScript with no server or database code, so the API and the chaincode can share it.   |
| [packages/zk](packages/zk)                         | The privacy math: patient secrets, commitments, the Merkle tree, building proofs, splitting a key among guardians. Includes the circuit and its compiled files.         |
| [apps/api](apps/api)                               | The web server. Signs staff in, sends commands to the ledger, stores documents, relays anonymous submissions, seals pending fills, streams live ledger activity.        |
| [chaincode](chaincode)                             | The smart contract that runs on the Hyperledger Fabric peers. A thin wrapper that hands every command to `packages/domain`.                                             |
| [apps/web](apps/web)                               | One React app with four faces: the staff console, the patient app (installable, works offline), the guardian app and the public pack check. Plus its own design system. |
| [network](network)                                 | Starts a real Fabric network, FireFly and IPFS in Docker and installs the chaincode.                                                                                    |
| [scripts](scripts)                                 | The dev runner, the demo (a seeded network with history), test runners and the shared seed.                                                                             |
| [bench](bench), [research](research), [docs](docs) | Performance benchmarks, privacy attack simulations with the recall evaluation, and the written report.                                                                  |
| [mobile](mobile)                                   | Design files for the phone layouts (a design kit, not part of the running app).                                                                                         |

### The key design decision: one set of rules, two ledgers

The API can run on two ledgers:

- **Local** ([apps/api/src/ledger/local.ts](apps/api/src/ledger/local.ts)): a key-value table in
  SQLite. No Docker needed. Used by `npm run dev`, `npm start`, `npm run sandbox`, plain
  `npm run demo`, and the API and browser tests that `npm test` and `npm run test:e2e` run.
- **Fabric** ([apps/api/src/ledger/fabric.ts](apps/api/src/ledger/fabric.ts)): a real Hyperledger
  Fabric network, reached through FireFly or the Fabric Gateway. The chaincode in
  [chaincode/src/contract.ts](chaincode/src/contract.ts) runs on the peers.

Both call the same function, `execute` in
[packages/domain/src/execute.ts](packages/domain/src/execute.ts), with the same commands. So a rule
lives in exactly one place, and everything you learn in `packages/domain` holds on both ledgers.
What differs is around the rules: where state is stored, how the caller is identified (the API
session, or a Fabric certificate mapped to an actor), where the time comes from (the server clock,
or the Fabric transaction's timestamp), and how commands that run at the same time are handled (a
one-at-a-time queue locally, Fabric's conflict check with retries). The rules never read a clock
themselves: the ledger passes `now` in. Both ledgers implement the `Ledger` interface in
[apps/api/src/ledger/types.ts](apps/api/src/ledger/types.ts).

### Where data lives

| Where                                                                           | What                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ledger state (key-value)                                                        | Lots, stock, shipments, permits, receipts, recalls, the Merkle trees, used commitments and nullifiers. Every key prefix is listed in `KEY_PREFIXES` in [packages/domain/src/model.ts](packages/domain/src/model.ts). On the local ledger this is the `entities` table of the API's database; on Fabric it is each peer's world state. |
| API database (SQLite, `apps/api/src/storage/database.ts`)                       | Staff users, sessions, invitations, drafts, imported recall notices, encrypted documents and the journal (one row per committed command). No patient identities: the only things patients send are anonymous side-effect reports, stored encrypted.                                                                                   |
| API data folder (one per profile, such as `.lotus-local-data/` for `npm start`) | The database file, the storage key, the safety authority's report key and the receipt signing key ([apps/api/src/storage/keys.ts](apps/api/src/storage/keys.ts)).                                                                                                                                                                     |
| Patient's browser                                                               | The vault: the patient's secret, permits, fills, guardians, encrypted with their passphrase in IndexedDB (`lotus-private-vault`).                                                                                                                                                                                                     |
| Staff browser                                                                   | Only preferences (theme, sidebar) and the request ids of unfinished commands.                                                                                                                                                                                                                                                         |

## 2. Six ideas to know before reading

These six ideas explain most of the code. Each has a longer entry in the glossary.

1. **Everything that changes the ledger is a named command.** `registerLot`, `ship`, `receive`,
   `issuePermit`, `dispense`, `recall`, `acknowledge`, `report`, `seal` and the rest are listed in
   `COMMANDS` in [packages/domain/src/commands/index.ts](packages/domain/src/commands/index.ts).
   Staff send `{ command, payload, requestId }` to `POST /api/commands`. The API also runs a few
   commands itself: the sealer (`seal`), the anonymous relay (`acknowledge`, `report`), document
   upload (`registerDocument`), accepting an invitation (`registerActor`) and the sandbox replay
   (`recall`). All of them go through `ledger.run` and `execute`. The only writes that skip
   `execute` are setup records: the relay and first operator actors, and on Fabric the `Bootstrap`
   and `EnrollIdentity` transactions.
2. **A command runs all or nothing, and only once.** A command reads and writes through a
   `WorkingState` ([packages/domain/src/state.ts](packages/domain/src/state.ts)) that holds every
   write in memory until the end. If any check fails it throws, and nothing is saved. Each command
   carries a request id; sending the same id again returns the stored result instead of running it
   twice. This is what makes it safe to retry after a timeout.
3. **Stock is a set of counters that never go negative.** For each (lot, organization) pair the
   ledger keeps buckets: `available`, `quarantine`, `inTransit`, `inbound`, `dispensed`, `returned`,
   `shrinkage` ([packages/domain/src/stock.ts](packages/domain/src/stock.ts)). Every movement goes
   through `adjust`, which refuses to go below zero.
4. **A fill records a commitment, not a person.** The patient's phone holds one random secret. For
   each fill it computes `commitment = Poseidon(secret, Poseidon(secret, index))` with a fresh index
   ([packages/zk/src/patient.ts](packages/zk/src/patient.ts)). The pharmacy records that number.
   Nobody can tell that two commitments came from the same phone.
5. **Fills are added to the lot's Merkle tree in a second step.** A dispense never touches the
   lot's tree. It records the fill under a key of its own, `pending:<lot>:<commitment>`, so fills at
   different pharmacies never conflict. Every two seconds the API's sealer runs the `seal` command
   ([packages/domain/src/commands/seal.ts](packages/domain/src/commands/seal.ts)). Seal sorts the
   pending commitments by value (so leaf order does not reveal when each fill happened), appends
   them to the tree, writes each as a public `leaf:` record that phones build their proofs from,
   deletes its `pending:` key, and records the new `root:` with the tree's size. This is called
   two-phase accumulation. The public feed lists pending fills too, so a phone sees its fill before
   it is sealed.
6. **Anonymous signals carry a proof and a nullifier.** To acknowledge a recall the patient proves,
   with a zero-knowledge proof, that one leaf of the lot's tree is theirs, without saying which. The
   proof includes a nullifier, a tag that is the same every time this patient signals about this
   recall, so the ledger can refuse a second signal without knowing who sent the first. A proof is
   only accepted against the root of a tree segment that held at least five fills (the anonymity
   floor, `ANONYMITY_FLOOR` in `commands/context.ts`), so the sender hides among at least five fills
   ([packages/domain/src/commands/signals.ts](packages/domain/src/commands/signals.ts)). Some tests
   lower the floor to 1 to stay small.

## 3. Reading order

Read the rules before the server, and the server before the screens: each layer makes more sense
once you know what the layer below it guarantees. The tests are worth reading too; their names are
plain sentences that describe a rule.

**Step 1. The story (30 minutes).**
[README.md](README.md), then sections 1, 4 and 5 of [docs/REPORT.md](docs/REPORT.md) ("Summary",
"The idea", "How it works, step by step"). Optionally run `npm run demo` and follow
[docs/DEMO.md](docs/DEMO.md) to see every role in action.

**Step 2. The rules: `packages/domain/src`.** This is the heart of the system.

1. [model.ts](packages/domain/src/model.ts): the nouns (Organization, Actor, Lot, Stock, Shipment,
   Permit, Recall, receipts). Skim it and come back when needed. `KEY_PREFIXES` at its end lists
   every kind of record the ledger stores (`lot:`, `stock:`, `permit:`, `used:`, `pending:` ...).
2. [keys.ts](packages/domain/src/keys.ts): builders for the keys several files share (`stock:`,
   `pending:`, `tree:`, `root:`, `leaf:`, `nullifier:`); simpler keys are written inline.
3. [errors.ts](packages/domain/src/errors.ts) and [validation.ts](packages/domain/src/validation.ts):
   `fail(condition, CODE, message, status)` is how every rule says no.
4. [state.ts](packages/domain/src/state.ts): `WorkingState`, the all-or-nothing scratchpad.
5. [crypto.ts](packages/domain/src/crypto.ts): `FIELD`, `topic` and `signal`, the hashing the
   ledger and the patient's browser must do identically.
6. [execute.ts](packages/domain/src/execute.ts): the front door. Request ids, the caller check,
   then the command's handler. [commands/context.ts](packages/domain/src/commands/context.ts)
   defines what every handler receives (including `now` and `ANONYMITY_FLOOR`).
7. [lookups.ts](packages/domain/src/lookups.ts) (`liveLot`, `loadStock`) and
   [stock.ts](packages/domain/src/stock.ts) (`adjust`): small helpers most commands use.
8. [commands/index.ts](packages/domain/src/commands/index.ts): the list of commands. Then the
   commands in the order goods move: [organizations.ts](packages/domain/src/commands/organizations.ts),
   [documents.ts](packages/domain/src/commands/documents.ts),
   [lots.ts](packages/domain/src/commands/lots.ts),
   [custody.ts](packages/domain/src/commands/custody.ts) (ship, receive, quarantine, shrinkage; a
   return is a `ship` with `kind: "return"`),
   [permits.ts](packages/domain/src/commands/permits.ts),
   [dispense.ts](packages/domain/src/commands/dispense.ts),
   [recalls.ts](packages/domain/src/commands/recalls.ts),
   [seal.ts](packages/domain/src/commands/seal.ts) with [segments.ts](packages/domain/src/segments.ts),
   [signals.ts](packages/domain/src/commands/signals.ts).
9. [projections.ts](packages/domain/src/projections.ts): the read side. `snapshot` builds what one
   staff member may see (their "workspace"); `publicFeed` builds the public bulletin patients read.
10. Tests in [packages/domain/test](packages/domain/test), especially `dispense.test.ts` and
    `signals.test.ts`.

**Step 3. The privacy math: `packages/zk`.**
[field.ts](packages/zk/src/field.ts) (the number range proofs work in),
[patient.ts](packages/zk/src/patient.ts) (secrets, commitments, nullifiers, permits),
[tree.ts](packages/zk/src/tree.ts) (the patient's copy of a lot's tree),
[prover.ts](packages/zk/src/prover.ts) (building a proof in Node: the demo seed and the red-team
tools use it; the browser builds its own circuit input in `apps/web/src/lib/patient/proofs.ts`),
[guardians.ts](packages/zk/src/guardians.ts) (2-of-3 key splitting), and the circuit itself,
[circuits/lotus_membership.circom](packages/zk/circuits/lotus_membership.circom), whose header
comment explains exactly what a proof proves.

**Step 4. The server: `apps/api/src`.**

1. [main.ts](apps/api/src/main.ts) and [config.ts](apps/api/src/config.ts): how the API starts and
   which profile (dev, local, sandbox, fabric) it runs.
2. [app.ts](apps/api/src/app.ts): builds everything in order and wires the middleware chain.
   [context.ts](apps/api/src/context.ts) lists the shared services every router receives, and
   [storage/database.ts](apps/api/src/storage/database.ts) the tables.
3. [http/auth.ts](apps/api/src/http/auth.ts) and [http/security.ts](apps/api/src/http/security.ts):
   sessions, CSRF, same-origin checks, rate limits.
4. [routes/session.ts](apps/api/src/routes/session.ts) and
   [routes/invitations.ts](apps/api/src/routes/invitations.ts): first-run setup creates the
   operator; invitations create every other staff account.
5. [routes/workspace.ts](apps/api/src/routes/workspace.ts): `GET /api/workspace` and
   `POST /api/commands`, the two routes the console lives on.
6. [ledger/types.ts](apps/api/src/ledger/types.ts), then [ledger/local.ts](apps/api/src/ledger/local.ts)
   with [ledger/repository.ts](apps/api/src/ledger/repository.ts). Leave
   [ledger/fabric.ts](apps/api/src/ledger/fabric.ts) and its helpers for later.
7. [routes/public.ts](apps/api/src/routes/public.ts) and
   [routes/anonymous.ts](apps/api/src/routes/anonymous.ts): what patients use, with no account.
8. [services/sealer.ts](apps/api/src/services/sealer.ts),
   [services/activity.ts](apps/api/src/services/activity.ts) and
   [services/stream.ts](apps/api/src/services/stream.ts): the background sealing, what the activity
   feed may show, and the live feed.
9. [apps/api/README.md](apps/api/README.md) has a map of every module.

**Step 5. The chaincode.** [chaincode/src/contract.ts](chaincode/src/contract.ts) (short, because
the rules are in `packages/domain`) and [chaincode/src/repository.ts](chaincode/src/repository.ts).

**Step 6. The web app: `apps/web/src`.**

1. [main.tsx](apps/web/src/main.tsx), [app/providers.tsx](apps/web/src/app/providers.tsx) and
   [app/router.tsx](apps/web/src/app/router.tsx): how the app starts and every URL it has.
2. [lib/api/client.ts](apps/web/src/lib/api/client.ts), [lib/api/endpoints.ts](apps/web/src/lib/api/endpoints.ts)
   and [lib/api/queries.ts](apps/web/src/lib/api/queries.ts): almost every call to the server goes
   through these three (the live stream and document downloads are the exceptions).
   [lib/api/types.ts](apps/web/src/lib/api/types.ts) has the shapes of everything the API returns,
   and [lib/ledger.tsx](apps/web/src/lib/ledger.tsx) the ledger status and live stream.
3. [app/console/sections.tsx](apps/web/src/app/console/sections.tsx) and
   [app/console/ConsoleShell.tsx](apps/web/src/app/console/ConsoleShell.tsx): the console's sections
   per role and its frame. Each section is a folder in `features/console/`.
4. One screen end to end: [features/console/counter](apps/web/src/features/console/counter) (the
   journey below walks through it).
5. The patient side: [app/patient/PatientShell.tsx](apps/web/src/app/patient/PatientShell.tsx),
   [features/patient/vault-context.tsx](apps/web/src/features/patient/vault-context.tsx),
   [lib/patient/vault.ts](apps/web/src/lib/patient/vault.ts),
   [features/patient/recall-context.tsx](apps/web/src/features/patient/recall-context.tsx),
   [lib/patient/recalls.ts](apps/web/src/lib/patient/recalls.ts),
   [lib/patient/proofs.ts](apps/web/src/lib/patient/proofs.ts), then
   [lib/patient/sealed.ts](apps/web/src/lib/patient/sealed.ts) (passphrase encryption),
   [lib/patient/credentials.ts](apps/web/src/lib/patient/credentials.ts) (importing permits and
   receipts) and
   [features/patient/alerts/use-signal.ts](apps/web/src/features/patient/alerts/use-signal.ts)
   (sending an acknowledgement or report).
6. The design system: [design/tokens.css](apps/web/src/design/tokens.css) (colors, sizes, themes)
   and [design/components](apps/web/src/design/components). Open `/design` in the running app to see
   every component. [apps/web/README.md](apps/web/README.md) explains the conventions.

**Step 7. Tooling, when you need it.** [scripts](scripts) (start with `dev.mjs` and `demo.ts`),
[network](network), the browser journeys in [apps/web/e2e](apps/web/e2e), [bench](bench) and
[research](research). network, bench and research each have a README; scripts and the e2e
journeys explain themselves in each file's header comment.

## 4. One journey: dispensing at the pharmacy counter

This follows one prescription fill from the patient's phone, through the pharmacist's screen, the
server, the ledger rules and back. Every file and function named here exists; open them side by side
as you read.

### Before the journey starts

- A prescriber issued a permit with `issuePermit`
  ([packages/domain/src/commands/permits.ts](packages/domain/src/commands/permits.ts)). The ledger
  stores only `holderCommit`, the keccak256 hash of the permit secret. The secret itself went to
  the patient as a link or QR code ([packages/zk/src/patient.ts](packages/zk/src/patient.ts),
  `newPermit`).
- The patient added the permit to their vault. The lot was shipped to the pharmacy and accepted
  there, so the pharmacy has `available` stock.

### Step 1. The patient shows a one-time code

The patient opens the Code tab ([features/patient/code/index.tsx](apps/web/src/features/patient/code/index.tsx))
and taps the button to make a code. The screen then calls `reserveCode` in
[lib/patient/vault.ts](apps/web/src/lib/patient/vault.ts), inside the vault's `transact` (which runs
vault changes one at a time), and `reserveCode`:

1. takes the next unused index and saves the vault **before** showing anything (`allocateIndex`),
   so an index can never be shown twice even if the phone crashes;
2. computes `commitmentAt(secret, index)` from `@lotus/zk`;
3. returns a `CounterCode`: the permit id, the permit secret, the commitment and the network name.
   The index itself is left out, because it would tell the pharmacy how many codes this patient has
   used.

[ShownCode.tsx](apps/web/src/features/patient/code/ShownCode.tsx) draws it as a QR code and checks
every five seconds whether a fill with that commitment has appeared. The code's three-minute
countdown exists only on the screen: the ledger never expires a code, it only refuses a commitment
it has seen before.

### Step 2. The pharmacist opens the counter

`/console/counter` is matched by the console routes in
[app/router.tsx](apps/web/src/app/router.tsx), which are generated from the `counter` entry in
[app/console/sections.tsx](apps/web/src/app/console/sections.tsx) (that entry also limits it to the
pharmacy role). The page is [features/console/counter/index.tsx](apps/web/src/features/console/counter/index.tsx),
and a single fill happens in [FillFlow.tsx](apps/web/src/features/console/counter/FillFlow.tsx).

### Step 3. Scanning the patient's code and the shelf pack

- The camera reader (`QrScanner` from [design](apps/web/src/design)) passes the text to
  `readCode`, which calls `parsePatientCode` in
  [lib/console/counter-code.ts](apps/web/src/lib/console/counter-code.ts). It checks the shape
  (a 64-digit hex secret, a decimal commitment) and refuses a code from another network.
- [PackStep.tsx](apps/web/src/features/console/counter/PackStep.tsx) reads the pack's barcode or
  `/verify` link with [lib/console/pack-code.ts](apps/web/src/lib/console/pack-code.ts) and finds
  the matching lot in the workspace. Without a barcode, the pharmacist can pick the lot from a list
  of the pharmacy's stock instead.

### Step 4. The safety review

`reviewFill` in [counter/review.ts](apps/web/src/features/console/counter/review.ts) runs six checks
(product, lot, recall, expiry, prescription balance, stock) and picks at most one block reason. The
reasons are tried in a fixed order: recalled or expired lot, code already used, wrong product,
expired prescription, no balance left, no stock. A pharmacy can only see a permit once it is bound
to that pharmacy, so on a first fill the product and balance rows read "checked at commit" (state
`ledger`): only the ledger can decide them.

FillFlow reads the **live** lot from the workspace, so a recall that lands while the pharmacist is
mid-fill blocks it at once. That works because the console keeps a live connection to
`/api/ledger/stream` (`LedgerStreamProvider` in [lib/ledger.tsx](apps/web/src/lib/ledger.tsx),
mounted by ConsoleShell): every new ledger event marks the workspace stale, so it is fetched again
and `reviewFill` sees the lot's new `recallId`. A block shows a red callout, the pharmacist's
device vibrates if it can (`haptic("error")`), and
[HandoverStrip.tsx](apps/web/src/features/console/counter/HandoverStrip.tsx) says not to hand over
the medicine.

These checks are a convenience for the pharmacist. The ledger checks everything again in step 8,
and the ledger's answer is the one that counts.

### Step 5. Sending the command

The pharmacist enters a quantity and presses Dispense. FillFlow got a `command` object from the
`useCommand` hook ([lib/api/queries.ts](apps/web/src/lib/api/queries.ts)) when it first rendered
(React hooks are called while rendering, never inside a click handler). Now `submit` builds the
payload `{ lotId, permitId, permitSecret, commitment, quantity }` and `dispenseNow` calls
`command.mutate({ name: "dispense", payload })`. That calls `runCommand` in
[lib/api/endpoints.ts](apps/web/src/lib/api/endpoints.ts), which:

1. makes a fingerprint (SHA-256) of the command, its payload and the session's CSRF token;
2. looks up that fingerprint in sessionStorage (`lotus.pending-commands`). If an earlier attempt of
   this exact command ended with an unknown outcome (a network error, or a code such as
   `COMMIT_UNKNOWN`), it reuses that attempt's request id; otherwise it makes a new random one (a
   caller can also pass its own id, which wins);
3. sends `POST /api/commands` through `request` in [lib/api/client.ts](apps/web/src/lib/api/client.ts),
   which adds the `X-CSRF-Token` header and turns error responses into an `ApiError`.

Because of step 2, a pharmacist who retries after a network timeout sends the same request id, and
the ledger returns the first result instead of dispensing twice.

### Step 6. The server receives it

[apps/api/src/app.ts](apps/api/src/app.ts) has set up the chain every request passes through:
security headers, JSON body parsing, the rate limit, then the session middleware from
[http/auth.ts](apps/api/src/http/auth.ts), which finds the staff member from the `lotus_session`
cookie and checks the CSRF token and the request's origin.

The route is `POST /commands` in [routes/workspace.ts](apps/api/src/routes/workspace.ts). It sits
behind the `authenticated` guard, which answers 401 `SIGN_IN_REQUIRED` when there is no session.
Then it calls `ledger.run(actorOf(req.user), command, payload, requestId)`.

### Step 7. The local ledger queues and stages it

`LocalLedger.run` in [ledger/local.ts](apps/api/src/ledger/local.ts) puts the command in a queue so
commands run strictly one at a time. `executeStaged` gives the domain a store whose writes go into
an in-memory map instead of the database, and calls `execute`.

### Step 8. The rules decide

`execute` in [packages/domain/src/execute.ts](packages/domain/src/execute.ts):

1. checks the request id's format;
2. looks for `command:<requestId>`: if it exists with the same content, it returns the stored result
   (this is the retry case); with different content, it refuses with `IDEMPOTENCY_CONFLICT`;
3. checks the caller matches an active actor on the ledger exactly (same role and organization)
   and, if the actor belongs to an organization, that the organization is active;
4. refuses an unknown command name (`UNKNOWN_COMMAND`);
5. runs the handler for `dispense`.

`dispense` in [commands/dispense.ts](packages/domain/src/commands/dispense.ts) requires the
pharmacy role and calls `dispenseOne`, which in order:

1. `liveLot`: the lot exists, is not recalled and has not expired;
2. `quantity`: a positive whole number;
3. `requireFillablePermit`: the permit exists, is not expired, is for this product, the patient's
   secret hashes to its `holderCommit` (`opensPermit`), it is not bound to another pharmacy, and its
   balance covers the quantity;
4. `requireUnusedCommitment`: the commitment is a valid number and has never been used;
5. `takeFromPharmacyStock`: the pharmacy accepted this lot, `available` goes down, `dispensed`
   goes up, and the pharmacy can never account for more than it received.

Then it writes the permit (lower balance, now bound to this pharmacy), the stock,
`used:<commitment>` (so the code can never be used again), the receipt, and
`pending:<lot>:<commitment>` (waiting to be sealed into the lot's tree), and records a `Dispensed`
event. No write mentions the patient.

If any check fails, `fail` throws a `DomainError` with a code such as `PERMIT_EXHAUSTED`, nothing
is written, and the error travels back to the counter as a readable message.

### Step 9. Saving and telling everyone

Back in `execute`, the result is stored under `command:<requestId>` and the working state is
flushed. `LocalLedger.saveWrites` applies every write and one journal row in a single SQLite
transaction, so either all of them land or none do. The journal row number serves as the block
number. `recordActivity` adds an entry to the activity log, and the live stream
([services/stream.ts](apps/api/src/services/stream.ts)), which listens to that log, pushes it to
every open console over Server-Sent Events. Activity entries are built from an allow-list
([services/activity.ts](apps/api/src/services/activity.ts)): for patient-related commands such as
`dispense` they name only the role, never the pharmacy, and the transaction id is a hash, so the
client's request id is never published.

The receipt stored on the ledger is unsigned. The route signs it on the way out with the network's
P-256 key (`receiptSigner` in [storage/keys.ts](apps/api/src/storage/keys.ts)), so the patient can
later prove the receipt is genuine, and answers `{ status: "committed", ledger, result }`.

### Step 10. The screen updates

`runCommand` forgets the request id (the outcome is known). `useCommand` marks the workspace and
the activity list as stale, so TanStack Query fetches them again and stock figures update
everywhere. FillFlow's `onSuccess` stores the receipt; [ReceiptView.tsx](apps/web/src/features/console/counter/ReceiptView.tsx)
shows it as a QR code the patient can scan, and a "Fill committed" message appears.

### The same journey on Fabric

With `npm run start:fabric`, step 7 runs in `FabricLedger.run` ([ledger/fabric.ts](apps/api/src/ledger/fabric.ts))
instead. It moves the permit secret out of the payload into Fabric's transient data (data that the
chaincode can read but that is never written to the ledger), submits through the Fabric Gateway,
and retries if two transactions touched the same key at once. On each peer, `Execute` in
[chaincode/src/contract.ts](chaincode/src/contract.ts) maps the caller's certificate to a staff
member and calls the very same `execute`. Errors come back as text like
`PERMIT_EXHAUSTED(400): Quantity exceeds the prescription balance.`, which the API turns back into a
normal error.

### What happens next

- **Sealing.** Every two seconds the sealer ([services/sealer.ts](apps/api/src/services/sealer.ts))
  asks the ledger for pending fills and submits `seal` as the anonymous relay, up to 200 at a time.
  [commands/seal.ts](packages/domain/src/commands/seal.ts) adds them to the lot's Merkle tree and
  stores the new root.
- **The patient's phone notices.** ShownCode sees the fill with its commitment and the code screen
  moves on. The patient can import the signed receipt.
- **A recall.** A regulator issues `recall` ([commands/recalls.ts](packages/domain/src/commands/recalls.ts)).
  The patient app polls the public feed every 30 seconds, or every 3 seconds while one of its fills
  is waiting to be sealed
  ([features/patient/recall-context.tsx](apps/web/src/features/patient/recall-context.tsx)), and
  matches its own commitments against the recalled lot's leaves on the phone
  ([lib/patient/recalls.ts](apps/web/src/lib/patient/recalls.ts)).
- **An anonymous answer.** The patient acknowledges. [lib/patient/proofs.ts](apps/web/src/lib/patient/proofs.ts)
  builds the Merkle path, runs the prover in a background worker
  ([prover.worker.ts](apps/web/src/lib/patient/prover.worker.ts)) and posts the proof to
  `/api/anonymous/ack` with no cookies. The API submits it as the relay
  ([routes/anonymous.ts](apps/api/src/routes/anonymous.ts)), and
  [commands/signals.ts](packages/domain/src/commands/signals.ts) checks, in order: the recall and
  the lot exist, the root is one the ledger recorded, its tree meets the anonymity floor, the action
  (or severity) is valid, the nullifier and report digest are well formed, the nullifier is unused,
  and last the Groth16 proof itself. Then it marks the nullifier as spent.

## 5. Glossary

**Acknowledgement.** A patient's anonymous answer to a recall: stopped taking it, returned it, or
asked a professional. Command `acknowledge`.

**Actor.** A ledger identity: a staff member (with a role and an organization) or the anonymous
relay. Stored under `actor:<id>`.

**Activity feed.** The live list of committed commands in the console (`/api/ledger/activity` and
the stream). Built from an allow-list: for patient-related commands it names only the role, and
transaction ids are hashes.

**Anonymity floor.** The smallest tree segment (5 fills by default, `ANONYMITY_FLOOR`) a proof may
be checked against, so a signal always hides its sender among at least five fills.

**Anonymous relay.** The API's own ledger identity (`anonymous-relay`). It submits patients' signals
and the `seal` command, so the ledger never sees a patient's network address or session.

**API.** Application programming interface. Here, the HTTP routes under `/api` that the browser
calls.

**Auditor.** A role that can read the journal of every committed command but change nothing.

**Backup.** An encrypted file of the patient's vault, keyed from the patient's secret. Recovery on
a new phone needs it together with two guardian shares.

**Batch (counter).** Several fills queued at the counter and dispensed in one `dispenseBatch`
command, all or nothing. An error names the failing item ("Item 2: ...").

**BN254 field.** The range of whole numbers (below a fixed large prime) that the proof system
computes in. Commitments and nullifiers must be inside it. See `packages/zk/src/field.ts`.

**Chaincode.** Fabric's name for a smart contract: code that runs on every peer and decides what
gets written. Here, the `Lotus` contract in `chaincode/src/contract.ts`.

**Bootstrap and enrollment (Fabric).** `Bootstrap` sets up a fresh channel (network name, operator,
anonymity floor); `EnrollIdentity` maps a certificate from the identity pool to an actor.
Manufacturers and distributors use Org2MSP certificates, everyone else Org1MSP.

**Channel.** A separate ledger inside one Fabric network. `npm run demo -- --fabric` and
`npm run test:fabric` each make a fresh channel, and `npm run test:e2e:fabric` makes one per
journey.

**Circuit.** The program a zero-knowledge proof is about, written in Circom
(`packages/zk/circuits/lotus_membership.circom`). It is compiled once into files the prover uses.

**Class I, II, III (recall).** How serious a recall is, Class I being the most dangerous.

**Counter code.** What the patient's phone shows at the pharmacy: `{ v, permitId, permitSecret,
commitment, network }` as a QR code, with a three-minute countdown on screen.

**Command.** A named, all-or-nothing change to the ledger, such as `ship` or `dispense`. See idea 1.

**Commitment.** The opaque number a pharmacy records instead of the patient:
`Poseidon(secret, Poseidon(secret, index))`. Only the patient's phone can recognize it as theirs.

**CSRF (cross-site request forgery).** An attack where another website makes your browser send a
request with your cookies. Every write made with a staff session must carry the `X-CSRF-Token`
header, which other sites cannot read, and every write must come from this site's own origin.

**Custody.** Who holds a lot. A handover is two-sided: the sender ships (`ship`) and the receiver
accepts or refuses (`receive`).

**Discovery.** After a restore, the patient app finds its fills again by trying commitment indexes
until 20 in a row are unused (`DISCOVERY_GAP`); recovery also skips 20 indexes ahead
(`RESTORE_INDEX_SKIP`) so it never reuses one.

**Dispense / fill.** Handing medicine to a patient against a permit. One fill is one dispense.

**Drafts.** Per-user work in progress that the server keeps encrypted, such as the counter's batch
queue.

**Domain.** The business rules, kept in `packages/domain` with no server or database code.

**Endorsement.** In Fabric, peers run a transaction and sign the result before it is ordered. Both
organizations must endorse here.

**Event (ledger).** A short note a command emits (for example `Dispensed`). It is returned in the
command's receipt and, on Fabric, carried in the `LotusCommitted` chaincode event. The activity
feed does not use it.

**Execute.** The one entry point that runs any command (`packages/domain/src/execute.ts`).

**External nullifier / topic.** The value a nullifier is tied to: one recall (for
acknowledgements) or one lot (for reports). See `topic` in `packages/domain/src/crypto.ts`.

**FireFly.** Hyperledger FireFly, a gateway that submits Fabric transactions and delivers events.
The API uses it for commands without secrets.

**Frontier.** The few node hashes the ledger keeps for each tree, just enough to add the next leaf
and compute the new root without storing every leaf's path.

**Groth16.** The zero-knowledge proof system used. Proofs are small and quick to check.

**Guardian.** A person who holds one of three shares of a patient's secret, in their own guardian
vault (IndexedDB `lotus-guardian-vault`). Any two shares recover the secret (Shamir secret
sharing); with it and the encrypted backup file, the patient restores their vault on a new phone.

**holderCommit.** The keccak256 hash of a permit's secret, stored on the ledger. At the counter the
patient's secret must hash to it.

**Idempotent.** Safe to repeat: running it twice has the same effect as once. Commands are
idempotent by request id.

**IndexedDB.** The browser's built-in database. The patient and guardian vaults live there.

**IPFS.** A content-addressed file network. In Fabric mode, encrypted documents can also be stored
in a private IPFS node.

**Journal.** The API's table of committed commands, one row each, used for the audit page and
activity feed.

**keccak256.** A standard hash function (the one Ethereum uses), used for permit secrets and topics.

**Lot.** One manufactured batch of a product. Its id is "0x" plus a SHA-256 hash of the
manufacturer, the code namespace, the product code and the lot number, so the same code and lot
number from two manufacturers are two different lots.

**Merkle tree.** A tree of hashes: leaves are hashed in pairs, the results in pairs again, up to one
root. Proving a leaf is in the tree needs only the root and one sibling per level. Each lot has one
(split into segments of up to 65,536 leaves).

**MSP.** Membership service provider: Fabric's name for an organization's identity and certificates.

**MVCC conflict.** Fabric refuses a transaction if a key it read was changed by another
transaction first. The API retries those.

**NDC.** National Drug Code, the US product code. Product codes carry a namespace: `NDC`, `GTIN`
(the international barcode number) or `LOCAL`.

**Network name.** The name of one LOTUS deployment, such as `lotus-local-v2` or
`lotus-sandbox-v2`. It is part of every nullifier topic and every receipt signature, so nothing
carries over between networks. A data folder is pinned to one ledger by its `ledger-profile.json`.

**Nullifier.** `Poseidon(secret, topic)`: the same for one patient and one topic every time, and
unlinkable to anything else. The ledger stores used nullifiers so each patient can signal once per
recall or per lot.

**Operator.** The role that runs the network: approves organizations and invites staff. The person
who completes first-run setup (`/setup`, allowed only from the server's own computer) becomes the
operator.

**Pending fill.** A fill's commitment waiting under `pending:` to be sealed into its lot's tree.

**Permit.** A digital prescription for a product, with a quantity balance and an expiry. The first
fill binds it to that pharmacy; `transferPermit` moves it.

**Poseidon.** A hash function designed to be cheap inside zero-knowledge circuits.

**Profile.** How the API is launched: `dev`, `local`, `sandbox` or `fabric`, each with its own data
folder (`.lotus-dev-data`, `.lotus-local-data`, `.lotus-sandbox-data`, `.lotus-data`).

**Projection.** A read-only view built from ledger state: `snapshot` (one staff member's workspace)
and `publicFeed` (the public bulletin).

**Proof (zero-knowledge).** Data that convinces a checker a statement is true ("one leaf of this
tree is mine") without revealing anything else (which leaf).

**Public reader.** The identity the API uses to read the public feed (`publicReader()` on each
ledger).

**PWA.** Progressive web app: a website that can be installed and works offline. The patient app is
one; `apps/web/public/sw.js` is its service worker.

**Quarantine.** A stock bucket for units that must not be sold: they can't be dispensed or shipped
on, and leave only as a return or a recorded loss. Returns and recalled stock arrive straight into
it.

**Recall.** A regulator's order to withdraw a lot. Recalled stock cannot be dispensed, and can ship
only as a return.

**Receipt.** The record of one fill, signed by the API with the network's P-256 key so the patient
can check it came from this network.

**Region.** A number standing for a district. Regional figures hide any count below five
(small-cell suppression) so small groups cannot be identified.

**Relay (role).** The `relay` actor role, held only by the anonymous relay.

**Report (adverse event).** A patient's anonymous side-effect report: a severity and a text
encrypted so only the safety authority can read it.

**Request id.** The id each command carries so a retry is recognized. See idea 2.

**Return.** A `ship` command with `kind: "return"`, sending stock back up the chain. It draws from
quarantine first.

**Root.** The single hash at the top of a Merkle tree. Proofs name the root they were made against.

**Safety authority.** The regulator role; the screens say "safety authority", the code says
`regulator`.

**Safety signal.** A lot flagged after enough anonymous reports (`signalThreshold`, 3 by default).

**Sandbox.** A separate API profile (port 8789) with the recall replay lab, for trying things
safely.

**Seal.** The command that moves pending fills into the lot's tree. See idea 5.

**Segment.** One tree of up to 65,536 leaves; a lot with more fills starts a new segment.

**Session.** A signed-in staff member's login, kept in the `lotus_session` cookie. The server
stores only a hash of the token.

**SSE (Server-Sent Events).** A one-way stream from server to browser over a normal HTTP response.
Used for live ledger activity (`/api/ledger/stream`).

**Shamir secret sharing.** Splitting a secret into shares so that a set number of them (here 2 of 3)
recover it and fewer reveal nothing.

**Signal hash.** A hash of the action (or severity) and the report's digest, bound into the proof
so the relay cannot change what a patient said.

**Shrinkage.** Stock lost, damaged or stolen, recorded with a reason.

**Snapshot.** See projection.

**Stock buckets.** The counters per lot and organization. See idea 3. `inbound` counts everything
an organization ever accepted (not stock on its way in), and `returned` counts units it shipped
back.

**Stock closure.** A pharmacy's `dispensed + returned + shrinkage` may never exceed its `inbound`:
it can never account for more than it received.

**TanStack Query.** The library that fetches, caches and refreshes server data in the web app
(`useQuery`, `useMutation`).

**Transient data.** Data passed to Fabric chaincode that it can read but that is never written to
the ledger. Permit secrets travel this way.

**Two-phase accumulation.** Dispense writes a pending fill; seal adds it to the tree later. See
idea 5.

**Vault.** The patient's encrypted store in the browser. The key comes from the passphrase
(at least 12 characters) through PBKDF2 with 600,000 rounds, so each guess is slow for an attacker.

**WorkingState.** The in-memory scratchpad a command reads and writes through; saved only if the
command succeeds. See idea 2.

**Workspace.** Everything one staff member is allowed to see, sent by `GET /api/workspace`.

## 6. How the code is written

- **Every source file opens with a header comment** saying what the file is for: `//` lines in
  TypeScript, the language's own comment style elsewhere. A `/** */` comment documents the
  declaration right below it, and shows up when you hover that name in an editor.
- **Rules say no with `fail`.** `fail(condition, "CODE", "Message", status)` throws a `DomainError`
  when the condition is false. The code is for programs, the message is for people.
- **Quantities are whole numbers stored as strings** and computed with `BigInt`, so very large
  values never lose precision.
- **Times on the ledger are seconds since 1970.** The web app's own timers use milliseconds.
- **Short names are kept for well-known conventions only:** `i` and `j` for loop counters, `id`,
  `t` for the translate function in the patient app (`const t = useT()`) or the test context in
  Node tests.
- **Patient text is translated** (English, Hindi, Kannada, Telugu in `apps/web/src/lib/i18n`);
  staff screens are in English.
- **Tests sit next to what they test** (`*.test.ts`) in the web app, and in a `test/` folder in
  each package. The browser journeys in `apps/web/e2e` drive the real app.

## 7. Running and testing

Node 22.18 or newer. Docker only for Fabric.

```bash
npm install
npm run dev          # API and web app on the local ledger; the web app reloads on save
npm run demo         # a seeded network with history; then follow docs/DEMO.md
npm test             # unit and API tests in every package
npm run typecheck    # type-check every package
npm run test:e2e     # the three browser journeys (set CHROMIUM_PATH if needed)
```

A good way to learn a rule is to change it and watch a test fail. For example, remove the
`COMMITMENT_REUSED` check in `packages/domain/src/commands/dispense.ts` and run
`npm test -w packages/domain`. Undo the change afterwards.
