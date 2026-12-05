// Anonymous recall acknowledgements and adverse-event reports, checked with real proofs.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import * as snarkjs from "snarkjs";
import { commitmentAt, newPatientSecret, proveMembership } from "@lotus/zk";
import { artifacts } from "@lotus/zk/artifacts";
import type { AdverseEventReport, Leaf, Lot, Recall } from "../src/index.ts";
import { signal, topic } from "../src/crypto.ts";
import { NETWORK, OPERATOR, RELAY, stockedPharmacy, World } from "./support/world.ts";

const REPORT_DIGEST = "c".repeat(64);

/**
 * One lot dispensed to three patients, then recalled. Real Groth16 proofs are generated with the
 * shipped artifacts, so these tests also pin the circuit, the tree and the engine together.
 */
let world: World;
let lot: Lot;
let recall: Recall;
let root: string;
const patient = newPatientSecret();

before(async () => {
  world = await World.create();
  const chain = await stockedPharmacy(world);
  lot = chain.lot;
  const issued = await world.issuePermit(chain.prescriber, "30");
  await world.dispense(chain.pharmacy, lot.id, issued, "1", commitmentAt(newPatientSecret(), 0));
  await world.dispense(chain.pharmacy, lot.id, issued, "1", commitmentAt(patient, 0));
  await world.dispense(chain.pharmacy, lot.id, issued, "1", commitmentAt(newPatientSecret(), 0));
  root = (await world.seal(lot.id))!;
  world.clock += 60;
  recall = await world.recall(chain.regulator, lot.id);
});

after(async () => {
  // snarkjs keeps a worker-backed curve alive; release it so the test process can exit.
  await (globalThis as { curve_bn128?: { terminate(): Promise<void> } }).curve_bn128?.terminate();
});

async function leaves(): Promise<string[]> {
  const listed = await world.repo.list<Leaf>(`leaf:${lot.id}:0:`);
  return Object.keys(listed)
    .sort()
    .map((key) => listed[key]!.commitment);
}

async function prove(kind: "ack" | "report", value: number, secret = patient, digest = "") {
  const scope = kind === "ack" ? recall.id : lot.id;
  const sealed = await leaves();
  const proved = await proveMembership({
    snarkjs,
    wasm: artifacts.wasm,
    zkey: artifacts.zkey,
    secret,
    index: 0,
    leaves: sealed,
    leafIndex: sealed.indexOf(commitmentAt(secret, 0).toString()),
    externalNullifier: topic(NETWORK, kind, scope),
    signalHash: signal(kind, value, digest),
  });
  return {
    lotId: lot.id,
    recallId: recall.id,
    segment: 0,
    root: proved.root.toString(),
    nullifierHash: proved.nullifierHash.toString(),
    proof: proved.proof,
  };
}

test("an anonymous report is accepted once per patient per lot", async () => {
  const submission = { ...(await prove("report", 3, patient, REPORT_DIGEST)), severity: 3 };
  assert.equal(submission.root, root, "the patient rebuilt the ledger's root from public leaves");
  const payload = { ...submission, reportDigest: REPORT_DIGEST, documentId: "encrypted-report-1" };
  const result = await world.run(RELAY, "report", payload);
  assert.equal(result.accepted, true);
  const stored = await world.entity<AdverseEventReport>(`report:${result.reportId}`);
  assert.deepEqual(stored, {
    id: result.reportId,
    lotId: lot.id,
    severity: 3,
    documentId: "encrypted-report-1",
    digest: REPORT_DIGEST,
    at: world.clock,
  });
  assert.equal((await world.entity<Lot>(`lot:${lot.id}`))?.reportCount, 1);

  const before = world.repo.dump();
  await assert.rejects(world.run(RELAY, "report", payload), {
    code: "ALREADY_SUBMITTED",
    status: 409,
  });
  await assert.rejects(world.run(RELAY, "report", { ...payload, severity: 5 }), {
    code: "ALREADY_SUBMITTED",
  });
  assert.equal(world.repo.dump(), before, "a reused nullifier changes nothing");
});

test("a nullifier with a leading zero is refused, so it can't count a signal twice", async () => {
  const submission = { ...(await prove("report", 3, patient, REPORT_DIGEST)), severity: 3 };
  const padded = { ...submission, nullifierHash: `0${submission.nullifierHash}` };
  await assert.rejects(
    world.run(RELAY, "report", { ...padded, reportDigest: REPORT_DIGEST, documentId: "again" }),
    { code: "INVALID_PROOF", message: "Invalid nullifier." },
  );
});

test("a proof is bound to its signal and root", async () => {
  const proved = await prove("ack", 2);
  const before = world.repo.dump();
  await assert.rejects(world.run(RELAY, "acknowledge", { ...proved, action: 1 }), {
    code: "INVALID_PROOF",
    message: "Membership proof could not be verified.",
  });
  await assert.rejects(world.run(RELAY, "acknowledge", { ...proved, action: 2, root: "1" }), {
    code: "UNKNOWN_ROOT",
  });
  await assert.rejects(world.run(RELAY, "acknowledge", { ...proved, action: 2, proof: {} }), {
    code: "INVALID_PROOF",
  });
  await assert.rejects(world.run(RELAY, "acknowledge", { ...proved, action: 4 }), {
    code: "INVALID_SIGNAL",
  });
  await assert.rejects(
    world.run(RELAY, "acknowledge", { ...proved, action: 2, recallId: "none" }),
    {
      code: "RECALL_NOT_FOUND",
    },
  );
  assert.equal(world.repo.dump(), before);

  const result = await world.run(RELAY, "acknowledge", { ...proved, action: 2 });
  assert.deepEqual(
    { accepted: result.accepted, recallId: result.recallId },
    { accepted: true, recallId: recall.id },
  );
  const stored = await world.entity<Recall>(`recall:${recall.id}`);
  assert.equal(stored?.acks, 1);
  assert.deepEqual(stored?.actions, { 1: 0, 2: 1, 3: 0 });
  await assert.rejects(world.run(RELAY, "acknowledge", { ...proved, action: 2 }), {
    code: "ALREADY_SUBMITTED",
  });
});

test("only the anonymous relay submits signals, with well-formed fields", async () => {
  await assert.rejects(world.run(OPERATOR, "report", {}), { code: "FORBIDDEN" });
  const base = { lotId: lot.id, segment: 0, root, severity: 2, proof: {} };
  await assert.rejects(world.run(RELAY, "report", { ...base, nullifierHash: "12x" }), {
    code: "INVALID_PROOF",
    message: "Invalid nullifier.",
  });
  await assert.rejects(
    world.run(RELAY, "report", { ...base, nullifierHash: "7", reportDigest: "not-hex" }),
    { code: "INVALID_REPORT" },
  );
  await assert.rejects(world.run(RELAY, "report", { ...base, severity: 6, nullifierHash: "7" }), {
    code: "INVALID_SIGNAL",
  });
});
