# LOTUS project report

**Lot-Oriented Traceability for Unlinkable Subjects.** A permissioned-blockchain system that traces
medicine lots to the pharmacy counter and tells patients about recalls without anyone holding a list
of which patient received which lot.

## 1. The problem

When a medicine lot is recalled, the people who most need to know are the patients who took it. Two
facts make that hard.

**Pharmacies often don't record the lot.** Prescribing and dispensing records usually stop at the
product. Gadgil et al. built automated recall notification for patients at a large health system,
and it worked technically, but they could not deploy it because a prescription could not be traced
to the lot actually dispensed [1]. Notifying everyone on the product over-notifies heavily: our
synthetic baseline reaches about 17–19% precision.

**Recording it creates a registry.** A central record of who received which lot reveals medication,
and often diagnosis. Supply-chain blockchains avoid this by stopping before the patient. That keeps
patients private, and leaves the recall unable to reach them.

LOTUS addresses both. It records the exact lot at dispensing, and it does so in a form that only the
patient's own device can recognize.

## 2. Objectives

1. Trace each lot from manufacturer to pharmacy, with two-sided custody on a shared ledger.
2. Record exact-lot dispensing without any patient identifier on the ledger.
3. Let patients learn privately whether a recall affects them.
4. Let patients acknowledge a recall or report a side effect anonymously, once each, in a form a
   regulator can trust.
5. Let patients recover from a lost device without a central account.
6. Make the system usable by non-technical people, including in regional languages.

## 3. What makes it different

The closest published systems each cover part of the problem.

| System             | Recall reaches patients           | Patient privacy                 | Zero-knowledge used for                           |
| ------------------ | --------------------------------- | ------------------------------- | ------------------------------------------------- |
| Agrawal et al. [2] | Supply-side stakeholders          | Not the focus                   | Not used                                          |
| ACTMeds [3]        | Supply-side acknowledgements      | Not stated                      | Hiding the regulator's incident details           |
| Medledger [4]      | Traceability, not recall          | Not the focus                   | Not used                                          |
| Gadgil et al. [1]  | Yes, through an identified portal | Fully identified                | Not used                                          |
| **LOTUS**          | **Yes, by local matching**        | **No identifier on the ledger** | **Proving a patient received a lot, anonymously** |

We found no published system that combines exact-lot dispensing without patient identity, recall
matching on the patient's device, and anonymous deduplicated responses. That search covered 368
scholarly records through OpenAlex and Crossref. It did not query IEEE Xplore, Scopus, the ACM Digital
Library or patent databases directly, so this is a finding from a broad search rather than proof of
absence.

The design borrows from two established ideas: commitments and nullifiers from Zerocash [5], and
server-publishes, device-matches notification from DP-3T [6] and CrowdNotifier [7].

## 4. Design

[Architecture](ARCHITECTURE.md) has the full detail. In short:

1. A prescriber issues a **permit** for a product, quantity and expiry. The ledger stores only a hash
   of the permit's secret.
2. At the counter, the patient's device derives a fresh **commitment**, and the pharmacy records it
   as a leaf in the lot's Merkle tree. The commitment reveals nothing, and two commitments from one
   patient can't be linked.
3. A regulator **recalls** a lot publicly on the ledger.
4. The patient's device downloads the public feed and **recomputes its own commitments** to find
   matches. Nothing is sent, so nobody can tell who matched. Official notices also appear before the
   vault is unlocked, so a patient without a saved receipt can still see that a recall exists.
5. To respond, the device builds a **Groth16 proof** that it knows the secret behind some leaf of the
   lot's tree, and sends it through an anonymous relay. The chaincode verifies the proof on the ledger
   and stores a **nullifier**, so each patient can respond once.

Patient secrets are split 2-of-3 among guardians with Shamir sharing, which gives recovery without a
central account.

## 5. Implementation

| Layer              | Technology                                                                      |
| ------------------ | ------------------------------------------------------------------------------- |
| Ledger             | Hyperledger Fabric 3.1, Raft ordering, two organizations that must both endorse |
| Gateway and events | Hyperledger FireFly with FabConnect                                             |
| Documents          | IPFS Kubo, private node, encrypted content only                                 |
| Zero knowledge     | Circom, Groth16 via snarkjs, Poseidon hashes, trees up to 2^16 leaves           |
| Benchmarks         | Hyperledger Caliper                                                             |
| Application        | TypeScript, React 19, Express, installable patient PWA                          |
| Languages          | English, Hindi, Kannada, Telugu in the patient app                              |

A single rule engine in `packages/domain` runs inside the chaincode and on a local ledger, so rules
can't drift between the two. The interface covers 29 screens across a staff console, patient app,
guardian vault and public verification page.

## 6. Evaluation

### 6.1 Correctness

| Suite            | Tests | Runs against                                         |
| ---------------- | ----- | ---------------------------------------------------- |
| Domain rules     | 42    | The rule engine                                      |
| Zero-knowledge   | 16    | The real circuit and prover                          |
| Chaincode        | 10    | The Fabric contract                                  |
| API              | 35    | The HTTP API on the local ledger                     |
| Web              | 166   | Components and client logic                          |
| Live Fabric      | 11    | The running network, through the Gateway and FireFly |
| Browser journeys | 3     | Every role, driven through the real interface        |

All pass. The three browser journeys (supply chain, patient, and care and safety) pass on real
Fabric, FireFly and IPFS, with real proofs verified in chaincode, as well as on the local ledger.
Running them on the real network found defects that the local ledger could not show, including
errors losing their HTTP status across the chaincode boundary and a ledger feed that froze past 100
events. All are fixed, and CI runs the live Fabric tests on every push.

A complete walkthrough on Fabric generated the patient's proof and had it accepted by the chaincode
in 2.8 seconds on a desktop browser. Proving time on phones has not been measured yet.

### 6.2 Security

Six simulated attacks ran against the real rule engine and prover (`research/redteam`). The
[threat model](THREAT_MODEL.md) gives the full reasoning.

| Attack                                       | Result         | Finding                                                   |
| -------------------------------------------- | -------------- | --------------------------------------------------------- |
| Link two fills of one patient                | Resisted       | Best classifier reaches 51.0%, against 50% for guessing   |
| Match a counter visit by timing              | Residual risk  | 94% unique at a quiet pharmacy, 2% with hourly batching   |
| Identify a rare drug in a small region       | Mitigated      | Cells under five are suppressed, so none can be recovered |
| Pharmacy and prescriber pool guardian shares | Trust boundary | Works only if the patient names both as guardians         |
| One patient files many reports               | Resisted       | The second proof shares a nullifier and is rejected       |
| Regulator view leaks an identifier           | Resisted       | None in 72 fields inspected                               |

![Share of dispenses unique by timing, with and without batching](figures/timing_attack.png)

### 6.3 Notification accuracy

This evaluation uses a **synthetic cohort**, not clinical data: 10,000 patients and 30 lot recalls,
with lost keys and misrecorded lots injected. `research/evaluation` reproduces it byte for byte.

| Method                       | Lost keys | Misrecorded lots | Precision | Sensitivity |
| ---------------------------- | --------- | ---------------- | --------- | ----------- |
| Product-code matching        | 5%        | 0.5%             | 18.6%     | 88.2%       |
| LOTUS                        | 5%        | 0.5%             | 99.7%     | 98.5%       |
| LOTUS with existing channels | 5%        | 0.5%             | 99.7%     | 99.8%       |
| Product-code matching        | 20%       | 2%               | 17.3%     | 86.9%       |
| LOTUS                        | 20%       | 2%               | 98.3%     | 94.9%       |
| LOTUS with existing channels | 20%       | 2%               | 98.4%     | 99.5%       |

These figures show the method's behaviour under the stated assumptions. They don't predict
real-world performance.

![Precision and sensitivity by method](figures/accuracy.png)

The chart sweeps lost phones with 1% of dispenses misrecorded and 80% of lost keys recovered by
guardians, so its values differ slightly from the 2% row in the table.

### 6.4 Performance

Measured with Hyperledger Caliper on one laptop running every component, on a two-organization
network with 1-second blocks. The [benchmark report](benchmarks/README.md) has all 27 rounds.

| Operation                                   | Sustained        | p95     |
| ------------------------------------------- | ---------------- | ------- |
| Recall check, one lot                       | 800 TPS          | 8 ms    |
| Register a lot                              | 200 TPS          | 141 ms  |
| Dispense, separate lots                     | 100 TPS          | 224 ms  |
| Dispense, 25-fill batch                     | About 51 fills/s | 1581 ms |
| Dispense, one lot shared by four pharmacies | Under 1 TPS      | 1065 ms |
| Public feed, 221 lots                       | 80 TPS           | 26 ms   |
| Public feed, 9001 lots                      | 4 TPS            | 1750 ms |

Two results matter most.

**One lot accepts about one fill per block.** Every fill updates the lot's Merkle frontier, so 214 of
240 concurrent fills on one lot hit read conflicts. The API resubmits them until they commit, which
is correct but slow. Spreading fills across lots, or batching them, avoids the conflict.

**The feed grows with the ledger.** After the run it was 4.95 MB, or about 1.0 MB compressed. The
API serves one cached copy to all patients, but each patient still downloads the whole feed.

## 7. Limitations

The [threat model](THREAT_MODEL.md) covers these in full.

- **Evaluation is synthetic.** No real patients or pharmacies were involved.
- **Small lots give small anonymity sets.** A report from a lot with four recipients hides its author
  among four people, and the system doesn't warn about this yet.
- **The pharmacy still sees the patient.** LOTUS stops that knowledge becoming a shared registry, and
  can't remove it.
- **Adoption is the hardest part.** LOTUS needs pharmacies to scan the lot at dispensing, which is the
  change the literature says is currently missing.
- **Alerts need the app open.** LOTUS supplements existing recall channels, and doesn't replace them.
- **The feed grows with every fill.** Every patient downloads every leaf and root.
- **Translations need review.** The Hindi, Kannada and Telugu text hasn't been reviewed by clinical
  or native-language reviewers, and API error messages remain in English. Safety wording needs that
  review before real use.
- **This is a single-host deployment** with `cryptogen` identities, one orderer and a local trusted
  setup.

## 8. Future work

1. Keep shared lots fast without narrowing anonymity sets, for example by appending leaves to the tree
   in a separate step rather than during each fill.
2. Warn patients when a lot's anonymity set is small, and measure how often that happens on real
   recall data.
3. Make the feed incremental, so a device only downloads what is new.
4. Evaluate against real openFDA recall events.
5. Measure proving time on low-end phones.
6. Run a small usability study with pharmacists and patients.

## 9. Running it

```bash
npm install
npm run demo              # local ledger
npm run demo -- --fabric  # real Fabric, FireFly, IPFS and chaincode proofs
```

The [demo guide](DEMO.md) walks through the whole story in about ten minutes.

## References

1. Gadgil MD, et al. Automating Individualized Notification of Drug Recalls to Patients: Complex
   Challenges and Qualitative Evaluation. JMIRx Med. doi:10.2196/68345
2. Agrawal D, et al. A robust drug recall supply chain management system using hyperledger blockchain
   ecosystem. Comput Biol Med, 2022. doi:10.1016/j.compbiomed.2021.105100
3. Sitaula A, et al. Zero-Knowledge Proof-Based Privacy-Preserving Pharmaceutical Traceability and
   Recall Using Blockchain. Blockchains, 2026. doi:10.3390/blockchains4020005
4. Uddin M, et al. Blockchain Medledger. Int J Pharm, 2021. doi:10.1016/j.ijpharm.2021.120235
5. Ben-Sasson E, et al. Zerocash: Decentralized Anonymous Payments from Bitcoin. IEEE S&P, 2014.
   doi:10.1109/sp.2014.36
6. Troncoso C, et al. Decentralized Privacy-Preserving Proximity Tracing. 2020.
   doi:10.3929/ethz-b-000448853
7. Lueks W, et al. CrowdNotifier: Decentralized Privacy-Preserving Presence Tracing. PoPETs, 2021.
   doi:10.2478/popets-2021-0074
