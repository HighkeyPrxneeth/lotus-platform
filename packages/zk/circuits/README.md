# Membership circuit

`lotus_membership.circom` lets a patient prove "one of the dispenses of lot X was mine" without
revealing which one. It backs two anonymous signals:

- **Recall acknowledgements**: one per patient per recall, which measures how well a recall
  reached patients.
- **Adverse-event reports**: one per patient per lot, with the encrypted report bound to the
  proof so a relay can't swap its contents.

## Public signals

In this order, which the verifier depends on:

| #   | Signal              | Meaning                                                               |
| --- | ------------------- | --------------------------------------------------------------------- |
| 0   | `root`              | a root of the lot's tree segment that the ledger committed            |
| 1   | `nullifierHash`     | `Poseidon(secret, externalNullifier)`, stored to block repeats        |
| 2   | `externalNullifier` | `topic(network, kind, recallId or lotId)` from `@lotus/domain/crypto` |
| 3   | `signalHash`        | `signal(kind, action or severity, reportDigest)`                      |

Private inputs are the patient `secret`, the dispense `index`, and the compressed Merkle path
(`depth`, `pathElements`, `pathIndices`, padded to 16 levels).

The hash (Poseidon over BN254), the maximum depth (16) and the leaf formula
`Poseidon(secret, Poseidon(secret, index))` must match `src/tree.ts`, `src/patient.ts` and the
ledger's frontier tree in `packages/domain/src/segments.ts`. Tests in both packages pin them
together with real proofs.

## Where proofs are verified

Verification happens on the ledger, inside the Fabric chaincode (and identically in the local
SQLite ledger), through the shared domain engine: `packages/domain/src/commands/signals.ts` calls
`snarkjs.groth16.verify` with `artifacts/verification_key.json`. A proof is accepted only if the
root was committed for that lot, the nullifier is unused on that network and the proof verifies;
the nullifier is then written in the same transaction.

Proofs are generated client-side, in the patient's browser, with `lotus_membership.wasm` and
`lotus_final.zkey` (served by the web app from `apps/web/public/zk/`).

## Artifacts

`packages/zk/artifacts/` ships the compiled witness generator, the proving key and the
verification key. Node code gets their absolute paths from `@lotus/zk/artifacts`:

```ts
import { artifacts, loadVerificationKey } from "@lotus/zk/artifacts";
artifacts.wasm; // …/packages/zk/artifacts/lotus_membership.wasm
artifacts.zkey; // …/packages/zk/artifacts/lotus_final.zkey
artifacts.verificationKey; // …/packages/zk/artifacts/verification_key.json
```

## Regenerating the artifacts

```bash
npm install --no-save circomlib     # once, at the repository root
npm run setup -w packages/zk        # runs circuits/setup.sh
```

The script compiles the circuit, runs (or downloads) the Powers of Tau, performs the Groth16
setup and writes the three files to `packages/zk/artifacts/`, then copies them to
`apps/web/public/zk/`. A new setup produces a new key pair, and a proof verifies only against the
pair it was made with, so the chaincode and web app must be redeployed together. Intermediate files go to
`circuits/build/`, which is not committed.
