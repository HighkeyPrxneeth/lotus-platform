# LOTUS benchmarks

[Hyperledger Caliper](https://hyperledger-caliper.github.io/caliper/) 0.7.1 measurements of the
LOTUS chaincode, using the official `fabric:fabric-gateway` binding. This folder is its own npm
project, not a workspace, because Caliper's dependency tree is large. The versions in
`package.json` are the ones that binding pins. Results and their interpretation are in
[`docs/benchmarks`](../docs/benchmarks/README.md).

## Running

```sh
npm run network:up     # if the network is not already running
npm run bench          # about 15 minutes
npm run bench -- --seconds 5   # shorter rounds, for checking the setup
npm run bench -- --rounds dispense-shared   # only rounds whose label starts with this
LOTUS_BENCH_WORKERS=10 npm run bench -- --rounds dispense-shared   # up to 10 pharmacies
```

`npm run bench` checks the network, installs Caliper on first use, prepares fixtures, runs every
round and writes `test-results/caliper/<run-id>/`:

| File              | Contents                                                             |
| ----------------- | -------------------------------------------------------------------- |
| `report.html`     | Caliper's report, with container resource use per round              |
| `summary.md`      | The results table                                                    |
| `summary.json`    | Every figure, ledger size before and after, and the reconciliation   |
| `caliper.log`     | Caliper's log, including the error for each failed transaction       |
| `rounds/<label>/` | Per-transaction records and the peer's ledger counters for the round |

Caliper's report has no percentiles, so the workload records each transaction's timing and
`report.ts` derives p50 and p95 from those records.

Caliper declares Node 22 or later and runs on the same Node as the rest of the repo, so no
container is needed. `LOTUS_FABRIC_CONFIG` overrides the path to `gateway.json`.

## Where the writes go

All writes go to the `lotus-smoke` channel; `lotus-operations` is never touched. Nothing is
deleted afterwards, so `lotus-smoke` grows with every run and the read rounds of a later run see
more state. Each run records the ledger size it started from. `npm run network:reset` clears it.

## Fixtures

`prepare.ts` works through the Fabric Gateway the way the Fabric smoke test does.

- **Staff** are fixed: `bench-manufacturer`, `bench-distributor`, `bench-prescriber`,
  `bench-regulator` and one `bench-pharmacy-<n>` per worker. Each is bound to a pool certificate
  the smoke test doesn't use, with fixed request IDs, so repeating a run reuses them.
- **Lots and permits** belong to one run: the run ID is in every lot number and request ID. Lots
  go through full two-sided custody to the pharmacies, and each pharmacy gets its own permit.
- **Patient commitments** come from `@lotus/zk` and are computed in advance, so they cost nothing
  inside the measured window.

## Rounds

`plan.ts` defines the rounds. All run with four workers at a fixed send rate or a linear ramp.

| Rounds              | Operation                                                                    |
| ------------------- | ---------------------------------------------------------------------------- |
| `public-feed-*`     | `PublicFeed` evaluate, as the API's public reader                            |
| `snapshot-*`        | `Snapshot` evaluate, as a pharmacy                                           |
| `recall-check-*`    | `PublicObject` of a lot, checking the answer against its known recall status |
| `register-lot-*`    | `registerLot` submit                                                         |
| `dispense-shared-*` | `dispense` on one lot, from each worker's pharmacy with its own stock        |
| `dispense-single-*` | `dispense` with one lot per worker                                           |
| `dispense-pool-*`   | `dispense` with 50 lots per worker, cycled round robin                       |
| `dispense-batch-*`  | `dispenseBatch` of 25 fills in a transaction, with one lot per worker        |
| `*-grown-*`         | The read rounds again, on the ledger the write rounds left behind            |

Send rates are open loop: a worker does not wait for a transaction before sending the next one, so
overload shows up as latency and failures. An MVCC conflict is a transaction the peer rejects
because a value it read was changed by another transaction first. The MVCC column comes from the
peer's `ledger_transaction_count` metric for the round, not from the client.

After the rounds, `reconcile.ts` compares Caliper's committed counts with the units dispensed and
lots registered on the ledger, and the run fails if they differ.
