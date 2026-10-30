# LOTUS benchmark results

**Status: short pilot, not the full run.** These figures come from a real Caliper run with
5-second rounds (`b26103018554d61`). The default 20-second `npm run bench` has not been completed
yet, and the round plan has changed since this pilot: scan rates are now probed from the ledger and
the closing reads run closed loop. Treat these numbers as indicative.

## Environment

AMD Ryzen 7 7735U (8 cores, 16 threads), 14.8 GiB RAM, single host, Docker 29.9.0, Node 26.11.1,
Caliper 0.7.1 with the `fabric:fabric-gateway` binding, 4 workers. Fabric 3.1.5, 2 orgs with one
peer each, Raft with 1 orderer, endorsement by both orgs, `BatchTimeout` 1s, 20 transactions per
block, one chaincode process serving both peers. Channel `lotus-smoke`, which held 333 lots and
347 leaves before this run and 1998 lots and 2126 leaves after it.

## Results

| Round                  | Send rate (TPS) | Throughput (TPS) | Avg (ms) | p50 (ms) | p95 (ms) | Success | Failed | MVCC conflicts | Blocks | chaincode CPU % | org1 peer CPU % | org2 peer CPU % | orderer CPU % |
| ---------------------- | --------------- | ---------------- | -------- | -------- | -------- | ------- | ------ | -------------- | ------ | --------------- | --------------- | --------------- | ------------- |
| public-feed-50tps      | 50.85           | 48.45            | 170      | 179      | 280      | 252     | 0      | 0              | 0      | 115             | 38              | 1               | 0             |
| public-feed-100tps     | 100.81          | 53.01            | 3217     | 3777     | 4649     | 500     | 0      | 0              | 0      | 113             | 59              | 1               | 0             |
| public-feed-200tps     | 200.84          | 39.41            | 8704     | 10228    | 11982    | 598     | 402    | 0              | 0      | 99              | 51              | 1               | 0             |
| public-feed-ramp       | 87.45           | 45.4             | 4820     | 4613     | 9650     | 1004    | 124    | 0              | 0      | 122             | 61              | 1               | 0             |
| snapshot-50tps         | 50.82           | 21.17            | 5313     | 6779     | 7220     | 252     | 0      | 0              | 0      | 109             | 59              | 1               | 0             |
| snapshot-100tps        | 100.79          | 23.16            | 13325    | 15003    | 16813    | 500     | 0      | 0              | 0      | 130             | 67              | 1               | 0             |
| snapshot-200tps        | 200.8           | 24.6             | 14848    | 16032    | 18346    | 513     | 487    | 0              | 0      | 141             | 72              | 1               | 0             |
| snapshot-ramp          | 87.31           | 18.29            | 17723    | 20684    | 23532    | 604     | 524    | 0              | 0      | 136             | 62              | 1               | 0             |
| recall-check-100tps    | 100.83          | 100.66           | 7        | 7        | 11       | 500     | 0      | 0              | 0      | 17              | 17              | 1               | 0             |
| recall-check-200tps    | 200.8           | 200.56           | 7        | 7        | 10       | 1000    | 0      | 0              | 0      | 26              | 37              | 1               | 0             |
| recall-check-400tps    | 400.64          | 400              | 8        | 7        | 15       | 2000    | 0      | 0              | 0      | 46              | 60              | 1               | 0             |
| recall-check-ramp      | 167.42          | 167.32           | 10       | 8        | 21       | 2252    | 0      | 0              | 0      | 40              | 44              | 1               | 0             |
| register-lot-25tps     | 25.82           | 21.9             | 416      | 377      | 886      | 128     | 0      | 0              | 7      | 11              | 8               | 12              | 2             |
| register-lot-50tps     | 50.77           | 42.89            | 237      | 201      | 364      | 252     | 0      | 0              | 13     | 18              | 15              | 24              | 4             |
| register-lot-100tps    | 100.79          | 100.06           | 114      | 114      | 196      | 500     | 0      | 0              | 25     | 29              | 24              | 36              | 6             |
| register-lot-ramp      | 44.01           | 40.32            | 276      | 266      | 559      | 564     | 0      | 0              | 29     | 30              | 22              | 30              | 5             |
| dispense-shared-4tps   | 5               | 0.59             | 1105     | 1116     | 1138     | 3       | 17     | 17             | 4      | 5               | 5               | 3               | 1             |
| dispense-shared-8tps   | 8.89            | 0.88             | 813      | 567      | 1076     | 4       | 36     | 36             | 4      | 7               | 6               | 4               | 1             |
| dispense-single-4tps   | 5               | 2.37             | 1056     | 1054     | 1064     | 12      | 8      | 8              | 4      | 3               | 4               | 3               | 1             |
| dispense-single-8tps   | 8.89            | 3.16             | 938      | 1060     | 1066     | 16      | 24     | 24             | 4      | 7               | 6               | 4               | 1             |
| dispense-pool-25tps    | 25.79           | 21.67            | 434      | 393      | 948      | 128     | 0      | 0              | 7      | 25              | 23              | 17              | 3             |
| dispense-pool-50tps    | 50.81           | 42.97            | 256      | 221      | 393      | 252     | 0      | 0              | 13     | 29              | 23              | 17              | 3             |
| dispense-pool-100tps   | 100.79          | 99.84            | 136      | 130      | 224      | 500     | 0      | 0              | 25     | 74              | 55              | 40              | 7             |
| dispense-pool-ramp     | 44.37           | 40.79            | 250      | 210      | 578      | 564     | 0      | 0              | 29     | 30              | 24              | 18              | 3             |
| dispense-batch-2tps    | 3               | 2.23             | 1362     | 1354     | 1385     | 12      | 0      | 0              | 3      | 0               | 3               | 2               | 0             |
| public-feed-grown-2tps | 3               | 2.79             | 314      | 281      | 424      | 12      | 0      | 0              | 0      | 28              | 12              | 1               | 0             |
| snapshot-grown-2tps    | 2.99            | 2.26             | 712      | 503      | 1311     | 12      | 0      | 0              | 0      | 0               | 1               | 1               | 0             |

Throughput counts committed transactions only. MVCC counts come from the peer's
`ledger_transaction_count` metric. Caliper's committed counts matched the ledger after the run:
1779 fills and 1444 lot registrations.

## Interpretation

- **Lot contention:** a lot accepts about one dispense per block. With one lot shared by four
  pharmacies, each with separate stock and permits, 53 of 60 dispenses failed with MVCC conflicts,
  so the conflicting keys are `lot:` and `tree:` rather than stock. With many lots there were no
  conflicts up to the 100 TPS tested.
- **Scans grow with the ledger:** `PublicFeed` and `Snapshot` read ledger-wide prefixes. Feed p50
  went from 179 ms at 50 TPS on about 340 leaves to 281 ms at 2 TPS on about 2100 leaves. The
  chaincode process sat near one full core while saturated, and past that the peer shed requests at
  its Gateway concurrency limit of 500.
- **Recall check:** `PublicObject` reads one lot and held 400 TPS with a p95 of 15 ms.

This is one laptop running every component, so it is not a production consortium measurement: there
is no network latency, and all organizations share the same CPU and disk.
