# @lotus/chaincode

The LOTUS Hyperledger Fabric contract (`Lotus`), run as a chaincode service. It is a thin
adapter: every business rule lives in `@lotus/domain`, which the local ledger in `apps/api` also
runs, so both backends behave identically.

- `src/contract.ts`: transaction functions `Bootstrap`, `EnrollIdentity`, `Execute`, `Snapshot`,
  `CommandResult`, `PublicFeed` and `PublicObject`. `Execute` emits `LotusCommitted` with
  `{requestId, command, events}`. The clock is the transaction timestamp
  (`ctx.stub.getTxTimestamp()`), which keeps endorsement deterministic. Permit secrets arrive as
  transient data (`credentials`) and never reach the ledger.
- `src/repository.ts`: the domain `Repository` over world state. `list(prefix)` is
  `getStateByRange(prefix, prefix + "￿")`, so projections read only the prefixes they need.
- `src/server.ts`: gRPC chaincode server. It requires `CHAINCODE_ID` (the installed package ID)
  and listens on `CHAINCODE_SERVER_ADDRESS` (default `0.0.0.0:9999`).
- `Dockerfile`: the image built from the repository root, with `@lotus/domain` and `@lotus/zk`
  at their real paths so Node's type stripping applies to them.

## Run

The network starts this service for you (`npm run network:up`). To build the image alone:

```bash
docker build -f chaincode/Dockerfile -t lotus/chaincode .
```

## Test

```bash
npm test -w chaincode          # contract against an in-memory stub
npm run typecheck -w chaincode
npm run test:fabric            # end to end, against the running network
```
