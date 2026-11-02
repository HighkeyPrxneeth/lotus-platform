# LOTUS benchmark results

Results of a full `npm run bench` (`b2611010919de81`): 27 rounds of 20 seconds on a freshly reset network. Run
it yourself with the commands in [`bench/README.md`](../../bench/README.md). Your numbers will
differ, because they depend on the machine.

## Environment

AMD Ryzen 7 7735U (8 cores, 16 threads), 14 GiB RAM, single host, Docker 29.9.0, Node 26.11.1,
Caliper 0.7.1 with the `fabric:fabric-gateway` binding, 4 workers. Fabric 3.1.5, 2 organizations
with one peer each, Raft with 1 orderer, endorsement by both organizations, `BatchTimeout` 1s, 20
transactions per block, one chaincode process serving both peers. Channel `lotus-smoke`, empty
before the run and holding 9001 lots and 6445 leaves after it.

## What was measured

| Operation                          | Sustained                | p95     | Limit                                       |
| ---------------------------------- | ------------------------ | ------- | ------------------------------------------- |
| Recall check, one lot              | 800 TPS                  | 8 ms    | Peer concurrency limit, reached on the ramp |
| Register a lot                     | 200 TPS                  | 141 ms  | Not reached                                 |
| Dispense, separate lots            | 100 TPS                  | 224 ms  | Saturates before 200 TPS                    |
| Dispense, 25-fill batch            | 2 TPS (about 51 fills/s) | 1581 ms | One transaction per lot per block           |
| Dispense, one lot, one pharmacy    | 3 TPS                    | 1065 ms | Read conflicts                              |
| Dispense, one lot, four pharmacies | Under 1 TPS              | 1065 ms | Read conflicts                              |
| Public feed, 221 lots              | 80 TPS                   | 26 ms   | Probed capacity                             |
| Public feed, 9001 lots             | 4 TPS                    | 1750 ms | Scans the ledger                            |

## Full results

| Round                | Send rate (TPS) | Throughput (TPS) | Avg (ms) | p50 (ms) | p95 (ms) | Success | Failed | MVCC conflicts | Other failures                           | Blocks | chaincode CPU % | org1 peer CPU % | org2 peer CPU % | orderer CPU % |
| -------------------- | --------------- | ---------------- | -------- | -------- | -------- | ------- | ------ | -------------- | ---------------------------------------- | ------ | --------------- | --------------- | --------------- | ------------- |
| public-feed-25pct    | 20.39           | 20.36            | 28       | 27       | 32       | 404     | 0      | 0              | 0                                        | 0      | 14              | 11              | 1               | 0             |
| public-feed-50pct    | 40.55           | 40.48            | 27       | 27       | 32       | 808     | 0      | 0              | 0                                        | 0      | 26              | 19              | 1               | 0             |
| public-feed-100pct   | 80.9            | 80.81            | 21       | 21       | 26       | 1616    | 0      | 0              | 0                                        | 0      | 42              | 34              | 1               | 0             |
| public-feed-ramp     | 35.79           | 35.75            | 24       | 24       | 30       | 720     | 0      | 0              | 0                                        | 0      | 21              | 17              | 1               | 0             |
| snapshot-25pct       | 8.61            | 8.57             | 92       | 93       | 106      | 172     | 0      | 0              | 0                                        | 0      | 28              | 13              | 1               | 0             |
| snapshot-50pct       | 17.01           | 16.95            | 77       | 76       | 101      | 340     | 0      | 0              | 0                                        | 0      | 49              | 22              | 1               | 0             |
| snapshot-100pct      | 33.82           | 33.69            | 73       | 73       | 85       | 676     | 0      | 0              | 0                                        | 0      | 88              | 40              | 1               | 0             |
| snapshot-ramp        | 15.1            | 15.02            | 81       | 80       | 99       | 300     | 0      | 0              | 0                                        | 0      | 39              | 19              | 1               | 0             |
| recall-check-200tps  | 200.19          | 200.14           | 5        | 5        | 7        | 4000    | 0      | 0              | 0                                        | 0      | 18              | 24              | 1               | 0             |
| recall-check-400tps  | 400.2           | 400.06           | 6        | 5        | 7        | 8000    | 0      | 0              | 0                                        | 0      | 35              | 54              | 1               | 0             |
| recall-check-800tps  | 800.2           | 799.96           | 6        | 6        | 8        | 16000   | 0      | 0              | 0                                        | 0      | 72              | 96              | 1               | 0             |
| recall-check-ramp    | 352.66          | 324              | 41       | 5        | 464      | 6597    | 515    | 0              | 515 peer limit                           | 0      | 30              | 41              | 1               | 0             |
| register-lot-50tps   | 50.2            | 50.1             | 200      | 200      | 363      | 1000    | 0      | 0              | 0                                        | 50     | 17              | 15              | 23              | 4             |
| register-lot-100tps  | 100.2           | 100.05           | 112      | 112      | 193      | 2000    | 0      | 0              | 0                                        | 100    | 31              | 28              | 42              | 7             |
| register-lot-200tps  | 200.19          | 199.78           | 91       | 88       | 141      | 4000    | 0      | 0              | 0                                        | 200    | 86              | 72              | 102             | 18            |
| register-lot-ramp    | 87.83           | 86.73            | 153      | 131      | 349      | 1780    | 0      | 0              | 0                                        | 89     | 30              | 27              | 39              | 6             |
| dispense-shared-4tps | 4.21            | 0.5              | 1058     | 1055     | 1065     | 10      | 70     | 70             | 0                                        | 14     | 4               | 3               | 2               | 1             |
| dispense-shared-8tps | 8.21            | 0.82             | 811      | 585      | 1063     | 16      | 144    | 144            | 0                                        | 16     | 7               | 6               | 5               | 1             |
| dispense-single-4tps | 4.21            | 2.39             | 807      | 1055     | 1058     | 48      | 32     | 32             | 0                                        | 12     | 3               | 4               | 3               | 1             |
| dispense-single-8tps | 8.2             | 3.11             | 871      | 1055     | 1065     | 64      | 96     | 96             | 0                                        | 16     | 6               | 6               | 4               | 1             |
| dispense-pool-50tps  | 50.2            | 50.09            | 208      | 208      | 369      | 1000    | 0      | 0              | 0                                        | 50     | 26              | 24              | 18              | 4             |
| dispense-pool-100tps | 100.2           | 99.96            | 137      | 142      | 224      | 2000    | 0      | 0              | 0                                        | 100    | 70              | 54              | 41              | 9             |
| dispense-pool-200tps | 200.2           | 33.11            | 4329     | 4543     | 7047     | 719     | 3281   | 911            | 1269 endorsement failed, 1111 peer limit | 83     | 93              | 63              | 44              | 9             |
| dispense-pool-ramp   | 87.88           | 68.92            | 604      | 287      | 2661     | 1587    | 193    | 76             | 117 endorsement failed                   | 84     | 61              | 43              | 33              | 7             |
| dispense-batch-2tps  | 2.22            | 2.05             | 1540     | 1535     | 1581     | 40      | 0      | 0              | 0                                        | 10     | 0               | 3               | 4               | 1             |
| public-feed-grown    | 4.86            | 3.68             | 1423     | 1398     | 1750     | 20      | 0      | 0              | 0                                        | 0      | 84              | 42              | 1               | 0             |
| snapshot-grown       | 3.3             | 2.81             | 1966     | 2164     | 2681     | 20      | 0      | 0              | 0                                        | 0      | 111             | 59              | 1               | 0             |

Throughput counts committed transactions only. MVCC counts come from the peer's
`ledger_transaction_count` metric. These rounds call the chaincode directly, so they show the
ledger's behaviour without the API's resubmission of conflicting commands.

Caliper's committed counts matched the ledger for all 8780 lot registrations, and differ by one of
6445 fills: in `dispense-pool-200tps` Caliper counted 719 successes while the peer validated 720, so
one transaction committed after its client gave up. The ledger's count is the correct one.

## Interpretation

- **In the tables above, a lot takes about one fill per block.** With four pharmacies sharing one lot,
  214 of 240 fills failed with read conflicts, because each fill wrote the lot's `lot:` counters and
  `tree:` frontier. Two-phase accumulation removes this limit; see below.
- **Overload is not graceful.** At 200 TPS on separate lots, throughput fell to 33 TPS, with failures
  split between read conflicts, the peer's Gateway concurrency limit of 500, and endorsement failures.
  The usable ceiling on this machine sits between 100 and 200 TPS.
- **Reads that scan grow with the ledger.** `PublicFeed` and `Snapshot` read ledger-wide prefixes.
  Feed p50 went from 21 ms on 221 lots to 1398 ms on 9001 lots and 6445 leaves, and snapshot p50 from
  73 ms to 2164 ms. The API serves all patients one cached feed for up to 5 seconds, so patient polling
  doesn't reach the ledger at this rate.
- **The feed's size is a real cost.** At the end of this run the feed was 4.95 MB, or about 1.0 MB
  compressed: 2.63 MB of lots, 1.28 MB of leaves and 1.04 MB of roots. Every patient downloads all of
  it on each check.
- **Recall check.** `PublicObject` reads one lot, and held 800 TPS with a p95 of 8 ms.

This is one laptop running every component, so it isn't a production consortium measurement. There
is no network latency, and all organizations share the same CPU and disk.

## Two-phase accumulation

The tables above were measured when each fill updated its lot's tree. Fills now write only their own
pending record, and a separate `seal` transaction folds named fills into the tree. These rounds repeat
the shared-lot workload with a sealer running every 2 seconds alongside the fills.

| Pharmacies on one lot | Send rate | Throughput before | Throughput after | Failed fills after |
| --------------------- | --------- | ----------------- | ---------------- | ------------------ |
| 4                     | 4 TPS     | 0.5 TPS           | 2.59 TPS         | 28 of 80           |
| 4                     | 8 TPS     | 0.82 TPS          | 3.19 TPS         | 96 of 160          |
| 4                     | 16 TPS    | Not measured      | 3.7 TPS          | 244 of 320         |
| 10                    | 4 TPS     | Not measured      | 4.31 TPS         | 0 of 80            |
| 10                    | 8 TPS     | Not measured      | 8.07 TPS         | 0 of 160           |
| 10                    | 16 TPS    | Not measured      | 9.58 TPS         | 130 of 320         |

Across the 10-pharmacy run, 24 seals folded all 430 committed fills with no failed seal, at a p50 of
494 ms. Caliper's counts matched the ledger.

- **The limit moved from the lot to the pharmacy.** Throughput levels off near one fill per pharmacy
  per block, because each fill still updates that pharmacy's own stock and permit records. In these
  rounds every fill from a worker shares one permit. Adding pharmacies raises throughput on the same
  lot, which the earlier design could not do.
- **That limit is far above real traffic.** The median English pharmacy handles 17.6 prescription
  forms per open hour, about one every 3.4 minutes, against one fill per second here.
- **A seal never conflicted with a fill.** A seal names its fills and reads them by key, so a fill
  arriving meanwhile is not in its read set. A range scan would be re-run at validation and fail.

The "before" rows are from the full run above, with the same send rates, on the same machine. The
10-pharmacy rows have no "before" row, because that run used four pharmacies. Repeat these with:

```sh
LOTUS_BENCH_WORKERS=10 npm run bench -- --rounds dispense-shared
```

`LOTUS_BENCH_WORKERS` can go up to 10, the number of spare Org1 certificates.
