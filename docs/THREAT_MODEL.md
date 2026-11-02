# LOTUS threat model

What LOTUS protects, against whom, and where it stops. The attack results come from
`npm start -w research/redteam`, which runs the real domain engine and Groth16 prover.

## Assets

| Asset                                | Why it matters                                           |
| ------------------------------------ | -------------------------------------------------------- |
| The link between a patient and a lot | Reveals a person's medication, and often their condition |
| The patient's root secret            | Opens every commitment the patient has                   |
| Permit secrets                       | Whoever holds one can fill the prescription              |
| Side-effect narratives               | Health information that may identify the writer          |
| Ledger integrity                     | Custody, recalls and safety signals must be trustworthy  |

## Actors and trust

| Actor                     | Trusted for                                        | Not trusted with                        |
| ------------------------- | -------------------------------------------------- | --------------------------------------- |
| Patient device            | The patient's own secret                           | Anyone else's data                      |
| Pharmacy, prescriber      | Honest records, and they see the patient in person | Learning what happens after the counter |
| Regulator                 | Issuing recalls, reading encrypted reports         | Knowing who the affected patients are   |
| Fabric organizations      | Endorsing by policy, one at a time                 | Rewriting history alone                 |
| API and relay operator    | Availability, and the sealed documents it stores   | Patient identity or proof contents      |
| Public, outside observers | Nothing                                            | Anything beyond the public feed         |

## What LOTUS guarantees

| Property                                  | Mechanism                                                       | Evidence                                                                                        |
| ----------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| No patient identifier on the ledger       | Permits and fills hold only commitments                         | A6: 72 fields inspected in regulator and public views, no identifier, secret or nullifier found |
| Fills can't be linked to each other       | Commitments are Poseidon outputs of independent indices         | A1: KS p = 0.81, the best classifier reaches 51.0% against 50% for guessing                     |
| Recall checks reveal nothing              | Matching runs on the device against a public feed               | No patient-specific request exists                                                              |
| One response per patient and topic        | Nullifiers stored by the chaincode                              | A5: repeat proofs and replays rejected with `ALREADY_SUBMITTED`, confirmed on live Fabric       |
| A response comes from a real recipient    | Groth16 membership proof verified in chaincode                  | `packages/zk/test`, A5                                                                          |
| A relay can't change a response           | `signalHash` binds the content to the proof                     | Circuit constraint, tested in `packages/zk/test`                                                |
| Late joiners can't acknowledge a recall   | Roots must predate the recall                                   | `POST_RECALL_ROOT` rule in `packages/domain/src/commands/signals.ts`                            |
| No single organization can forge a record | Both organizations must endorse                                 | Fabric endorsement policy                                                                       |
| Small regional counts stay hidden         | Cells under five are suppressed, with complementary suppression | A3: 20.6% of cells would otherwise expose at most 2 patients                                    |

## Known limits

These are real and should be stated in any evaluation of the system.

### The pharmacy knows who it served

A pharmacist sees the patient, and knows which lot they handed over. LOTUS doesn't hide that, and
can't. What it prevents is that knowledge becoming a queryable, shared registry.

### Small lots give small anonymity sets

A proof hides the patient among the recipients of that lot, and no further. If a lot reached four
patients, a report hides its author among four people. Combined with a pharmacy's own knowledge, a
small lot can be close to identifying.

The chaincode therefore refuses a proof against a root holding fewer than five records, the same
floor the regional release uses. A modified app can't skip the rule, and the patient app explains
it before spending time on a proof. Alerts are unaffected, because matching stays on the device.

The floor has limits:

- **It counts records, not people.** One patient with five fills looks like five records, so the
  real crowd can be smaller than the floor.
- **A dishonest pharmacy could pad a lot** with fake fills to reach the floor. It would have to spend
  valid permits and stock to do so, but the ledger can't tell a padded fill from a real one.
- **A recalled lot can't grow.** Dispensing stops, so a small recalled lot stays under the floor and
  its recipients can't respond anonymously. The app sends them to their pharmacist.
- **A serious side effect shouldn't wait.** On a small lot the app says nothing was sent, and points
  the patient to their pharmacist or doctor and to emergency services.

### Dispense timing

An observer who watches a counter can try to match a visit to a commit time.

| Dispenses per hour | Submitted immediately | Batched every 15 minutes | Batched hourly |
| ------------------ | --------------------- | ------------------------ | -------------- |
| 4                  | 94% unique            | 37% unique               | 2% unique      |
| 20 or more         |                       | 0% unique                |                |

`dispenseBatch` is the mitigation, and quiet pharmacies need it most (A2, residual risk).

### Relay metadata

The relay can see the IP address, the time and the size of each request, even though it can't read
proof contents or link them on the ledger. A relay operator who keeps logs could correlate a device
across requests. Pairing it with an anonymizing network would reduce this. LOTUS doesn't include
one.

### Guardian collusion

If a patient names their pharmacist and prescriber as two of their guardians, those two can reconstruct
the secret (A4, a trust boundary). The app advises choosing people who don't know each other, and
one family guardian removes the risk.

### Report narratives

Free text can identify its writer. The app warns about this before submission, but it can't prevent
it. Reports are also linkable to a lot by design.

### Device compromise

Malware on an unlocked device can read the vault. Vault keys come from PBKDF2-SHA-256 with 600,000
iterations, so a weak passphrase can be attacked offline if the encrypted vault is stolen.

### Availability and detection

Personal matching only runs while the app is open and unlocked, so a patient who never opens it hears
nothing. Public recall notices show on the locked screen, but they can't tell a patient they are
affected.
LOTUS supplements existing recall channels and doesn't replace them. A patient who loses their
secret with no guardians loses their records for good.

### Dependence on correct recording

A pharmacy that scans the wrong lot produces a wrong match, and one that doesn't record a fill
produces none. The synthetic evaluation models this, but it hasn't been measured in a real pharmacy.

### Trusted setup

The Groth16 parameters come from a local ceremony. Anyone holding the toxic waste could forge
membership proofs. Production needs a public multi-party ceremony.

### This deployment

Single host, `cryptogen` identities, one orderer, no HSMs. It demonstrates the design, not a
production security posture.

## Staff-side controls

- Passwords use scrypt with a per-user salt, and staff join by single-use invitation.
- Sessions use cookies with CSRF tokens and a same-origin guard.
- First-run setup only works from the loopback address.
- The API rate-limits per address and sets a strict Content Security Policy.
- All published network ports bind to `127.0.0.1`.
