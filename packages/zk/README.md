# @lotus/zk

The patient-side zero-knowledge toolkit. It contains the membership circuit, the shipped Groth16
artifacts, the prover, the lot Merkle tree, patient commitments and guardian recovery. The main
entry point is browser-safe and is used by the patient PWA, the API tests and the red-team
simulations.

## Public API

`@lotus/zk` (browser-safe):

| Module         | Exports                                                                                                         |
| -------------- | --------------------------------------------------------------------------------------------------------------- |
| `patient.ts`   | `newPatientSecret`, `nonceAt`, `commitmentAt`, `nullifierHash`, `matchRecalls`, `newPermit`, `counterQrPayload` |
| `tree.ts`      | `LotMerkleTree`, `MAX_DEPTH`                                                                                    |
| `prover.ts`    | `proveMembership`                                                                                               |
| `guardians.ts` | `splitSecret`, `recoverSecret`                                                                                  |
| `field.ts`     | `SNARK_SCALAR_FIELD`, `randomFieldElement`, `toField`, `toHex32`                                                |

`@lotus/zk/artifacts` (Node only):

```ts
import { artifacts, loadVerificationKey } from "@lotus/zk/artifacts";
```

- `artifacts` gives the absolute paths `{ wasm, zkey, verificationKey }` of the files in
  `artifacts/`. `loadVerificationKey()` parses the verification key. The raw files can also be
  resolved as `@lotus/zk/artifacts/<file>`.
- `proveMembership({ snarkjs, wasm, zkey, secret, index, leaves, leafIndex, externalNullifier, signalHash })`
  returns `{ root, nullifierHash, proof, publicSignals }`. Its `proof` is the snarkjs proof object
  that the ledger verifies as-is. Compute `externalNullifier` and `signalHash` with `topic()` and
  `signal()` from `@lotus/domain/crypto`.

## How commitments, nullifiers and trees fit together

```
 secret (field element, device only) ── splitSecret ──▶ 3 guardian shares (any 2 recover)
   │
   ├─ commitment_i = P(secret, P(secret, i))   one per dispense, given to the pharmacy as a QR code
   │        │
   │        ▼
   │   lot tree segment (lean incremental Merkle tree, depth ≤ 16)
   │        leaves: [c_0, c_1, …]  ──▶ root  (the ledger records every root)
   │
   └─ nullifier = P(secret, topic)             one per patient per recall / per lot
            │
            ▼
   proof: "I know a secret behind some leaf under this root"
     public signals: [root, nullifier, topic, signalHash]
 P = Poseidon over BN254
```

Nonces are derived from the secret, so a recovered secret recovers the whole dispense history.
`matchRecalls` finds the patient's own dispenses locally by scanning `commitment_0, 1, …`
against the public leaves, stopping after a gap of 20 indices. The ledger never learns which
leaves belong to whom.

See [`circuits/README.md`](circuits/README.md) for the circuit, where proofs are verified and
how to regenerate the artifacts.

## Test

```bash
npm test -w packages/zk            # node --test; includes a real proof against the shipped keys
npm run typecheck -w packages/zk
```
