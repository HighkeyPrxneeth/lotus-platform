/**
 * End-to-end tests of the anonymous relay with real zero-knowledge proofs: the anonymity
 * floor, encrypted side-effect reports, the safety signal, recall acknowledgements, and that
 * the public activity feed never carries patient data.
 */
import assert from "node:assert/strict";
import {
  constants,
  createCipheriv,
  createPublicKey,
  publicEncrypt,
  randomBytes,
  randomUUID,
} from "node:crypto";
import { test } from "node:test";
import * as snarkjs from "snarkjs";
import { signal, topic } from "@lotus/domain/crypto";
import { commitmentAt, newPatientSecret, newPermit, proveMembership } from "@lotus/zk";
import { artifacts } from "@lotus/zk/artifacts";
import type { LocalLedger } from "../src/ledger/local.ts";
import { client, staffWorkspace, startService, stockedLot } from "./support/harness.ts";

/** The only fields a public activity item may have. */
const ACTIVITY_FIELDS = new Set([
  "txId",
  "block",
  "command",
  "actorRole",
  "orgName",
  "at",
  "status",
]);

test("a real proof is refused below the anonymity floor and accepted at it", async (t) => {
  // snarkjs keeps worker threads for its elliptic curve (bn128) alive; stop them so the test
  // process can exit.
  t.after(() =>
    (globalThis as { curve_bn128?: { terminate(): Promise<void> } }).curve_bn128?.terminate(),
  );
  const { base, service } = await startService(t, { anonymityFloor: 3 });
  const workspace = await staffWorkspace(base);
  const { staff } = workspace;
  const anonymous = client(base);
  const lot = await stockedLot(workspace);
  const credential = newPermit();
  const { permit } = (
    await staff.Clinic.command("issuePermit", {
      code: lot.code,
      namespace: "NDC",
      quantity: "60",
      expiry: Math.floor(Date.now() / 1000) + 3600,
      holderCommit: credential.holderCommit,
    })
  ).result;
  const fill = (commitment: bigint) =>
    staff["Pharmacy A"].command("dispense", {
      lotId: lot.id,
      permitId: permit.id,
      permitSecret: credential.permitSecret,
      quantity: "1",
      commitment: commitment.toString(),
    });
  // Two fills, one below the floor of three; a third fill is added before the second try.
  const secret = newPatientSecret();
  await fill(commitmentAt(secret, 0));
  await fill(commitmentAt(newPatientSecret(), 0));

  /** Seals waiting fills, then proves membership of the patient's fill and sends a report. */
  async function report() {
    await service.sealer.flush();
    const feed = await anonymous.call("/public/feed");
    assert.equal(feed.anonymityFloor, 3);
    assert.equal(feed.pending.length, 0, "the sealer drained every fill");
    const leaves = feed.leaves
      .filter((leaf: { lotId: string }) => leaf.lotId === lot.id)
      .map((leaf: { commitment: string }) => leaf.commitment);
    const uploaded = await anonymous.call("/anonymous/upload", {
      envelope: { v: 1, key: "a", iv: "b", data: randomUUID() },
    });
    const proved = await proveMembership({
      snarkjs,
      wasm: artifacts.wasm,
      zkey: artifacts.zkey,
      secret,
      index: 0,
      leaves,
      leafIndex: leaves.indexOf(commitmentAt(secret, 0).toString()),
      externalNullifier: topic(feed.network, "report", lot.id),
      signalHash: signal("report", 2, uploaded.digest),
    });
    return anonymous.call("/anonymous/report", {
      requestId: randomUUID(),
      lotId: lot.id,
      segment: 0,
      root: proved.root.toString(),
      nullifierHash: proved.nullifierHash.toString(),
      proof: proved.proof,
      severity: 2,
      reportDigest: uploaded.digest,
      documentId: uploaded.id,
    });
  }

  const refused = await report();
  assert.equal(refused.status, 400);
  assert.equal(refused.error.code, "ANONYMITY_FLOOR");

  await fill(commitmentAt(newPatientSecret(), 0));
  const accepted = await report();
  assert.equal(accepted.status, 200, JSON.stringify(accepted.error));
  assert.equal(accepted.result.accepted, true);
});

test("anonymous proofs: encrypted reports, safety signal, recall and acknowledgement", async (t) => {
  // snarkjs keeps worker threads for its elliptic curve (bn128) alive; stop them so the test
  // process can exit.
  t.after(() =>
    (globalThis as { curve_bn128?: { terminate(): Promise<void> } }).curve_bn128?.terminate(),
  );
  const { base, service } = await startService(t);
  const workspace = await staffWorkspace(base);
  const { staff } = workspace;
  const pharmacy = staff["Pharmacy A"];
  const regulator = staff.Authority;
  const anonymous = client(base);
  const lot = await stockedLot(workspace);
  const credential = newPermit();
  const permit = (
    await staff.Clinic.command("issuePermit", {
      code: lot.code,
      namespace: "NDC",
      quantity: "60",
      expiry: Math.floor(Date.now() / 1000) + 3600,
      holderCommit: credential.holderCommit,
    })
  ).result.permit;
  const secret = newPatientSecret();
  const dispense = (patient: bigint, index: number, quantity = "1") =>
    pharmacy.command("dispense", {
      lotId: lot.id,
      permitId: permit.id,
      permitSecret: credential.permitSecret,
      quantity,
      commitment: commitmentAt(patient, index).toString(),
    });
  assert.equal((await dispense(secret, 0, "30")).status, 200);
  let recall: { id: string } | undefined;
  let reportObject: { id: string; digest: string };
  // Every value that could identify the patient; the last subtest checks none is public.
  const patientValues: string[] = [permit.id, credential.permitSecret, credential.holderCommit];

  /** Builds the request body of an anonymous report or acknowledgement with a real proof. */
  async function proof(
    kind: "report" | "ack",
    value: number,
    reportDigest = "",
    proofSecret = secret,
  ) {
    await service.sealer.flush();
    const feed = await anonymous.call("/public/feed");
    const leaves = feed.leaves
      .filter((leaf: { lotId: string }) => leaf.lotId === lot.id)
      .map((leaf: { commitment: string }) => leaf.commitment);
    const leafIndex = leaves.indexOf(commitmentAt(proofSecret, 0).toString());
    const proved = await proveMembership({
      snarkjs,
      wasm: artifacts.wasm,
      zkey: artifacts.zkey,
      secret: proofSecret,
      index: 0,
      leaves,
      leafIndex,
      externalNullifier: topic(feed.network, kind, kind === "ack" ? recall!.id : lot.id),
      signalHash: signal(kind, value, reportDigest),
    });
    patientValues.push(proved.nullifierHash.toString(), ...leaves);
    return {
      requestId: randomUUID(),
      lotId: lot.id,
      recallId: recall?.id,
      segment: 0,
      root: proved.root.toString(),
      nullifierHash: proved.nullifierHash.toString(),
      proof: proved.proof,
      ...(kind === "ack" ? { action: value } : { severity: value, reportDigest }),
    };
  }

  await t.test(
    "real anonymous encrypted side-effect report and protected narrative retrieval",
    async () => {
      // Encrypt the report the way the browser does: AES-GCM text, tag appended, and the AES
      // key encrypted with RSA-OAEP to the safety authority's public key.
      const { jwk } = await anonymous.call("/public/safety-key");
      const key = randomBytes(32);
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      const data = Buffer.concat([
        cipher.update("A rash after two days"),
        cipher.final(),
        cipher.getAuthTag(),
      ]);
      const envelope = {
        v: 1,
        key: publicEncrypt(
          {
            key: createPublicKey({ key: jwk, format: "jwk" }),
            oaepHash: "sha256",
            padding: constants.RSA_PKCS1_OAEP_PADDING,
          },
          key,
        ).toString("base64"),
        iv: iv.toString("base64"),
        data: data.toString("base64"),
      };
      const uploaded = await anonymous.call("/anonymous/upload", { envelope });
      reportObject = { id: uploaded.id, digest: uploaded.digest };
      patientValues.push(uploaded.id, uploaded.digest);
      const payload = { ...(await proof("report", 3, uploaded.digest)), documentId: uploaded.id };
      assert.equal(
        (await anonymous.call("/anonymous/report", { ...payload, severity: 4 })).error.code,
        "INVALID_PROOF",
      );
      const accepted = await anonymous.call("/anonymous/report", payload);
      assert.equal(accepted.status, 200);
      patientValues.push(accepted.result.reportId);
      assert.equal(
        (await anonymous.call("/anonymous/report", { ...payload, requestId: randomUUID() })).error
          .code,
        "ALREADY_SUBMITTED",
      );
      const text = await regulator.call(`/reports/${accepted.result.reportId}`);
      assert.equal(text.text, "A rash after two days");
      assert.equal(
        (await staff.Manufacturer.call(`/reports/${accepted.result.reportId}`)).status,
        403,
      );
      assert.equal((await anonymous.call("/anonymous/other", payload)).status, 404);
    },
  );

  await t.test(
    "incremental lot roots accept compressed real proofs and raise a threshold event once",
    async () => {
      for (let round = 1; round <= 2; round++) {
        const recipient = newPatientSecret();
        assert.equal((await dispense(recipient, 0)).status, 200);
        const payload = {
          ...(await proof("report", 3, reportObject.digest, recipient)),
          documentId: reportObject.id,
        };
        const report = await anonymous.call("/anonymous/report", payload);
        assert.equal(report.status, 200);
        assert.equal(
          report.result.events.some((event: { type: string }) => event.type === "SafetySignal"),
          round === 2,
        );
      }
      const current = await (service.ledger as LocalLedger).repository.get<Record<string, unknown>>(
        `lot:${lot.id}`,
      );
      assert.equal(current?.reportCount, 3);
      assert.equal(current?.safetySignal, true);
    },
  );

  await t.test(
    "regulator-only recall, blocked dispense, anonymous acknowledgement and suppression",
    async () => {
      const payload = {
        lotId: lot.id,
        classification: 2,
        reason: "Official quality investigation",
        instructions: "Contact your pharmacy or prescriber today.",
      };
      assert.equal((await staff.Manufacturer.command("recall", payload)).status, 403);
      const result = await regulator.command("recall", payload);
      assert.equal(result.status, 200);
      recall = result.result.recall;
      assert.equal((await dispense(secret, 3)).error.code, "LOT_RECALLED");
      const ack = await proof("ack", 2);
      assert.equal((await anonymous.call("/anonymous/ack", ack)).status, 200);
      assert.equal(
        (await anonymous.call("/anonymous/ack", { ...ack, requestId: randomUUID() })).error.code,
        "ALREADY_SUBMITTED",
      );
      const view = await regulator.call("/workspace");
      assert.equal(view.recalls[0].acks, 1);
      assert.equal(view.regions[0].cells[0].records, null);
      const stored = await (service.ledger as LocalLedger).repository.get<{ recallId: string }>(
        `lot:${lot.id}`,
      );
      assert.equal(stored?.recallId, recall!.id);
    },
  );

  await t.test("ledger activity and status carry no patient data", async () => {
    const activity = await anonymous.call("/ledger/activity?limit=100");
    const status = await anonymous.call("/ledger/status");
    const commands = new Set(activity.items.map((item: { command: string }) => item.command));
    for (const command of ["dispense", "issuePermit", "report", "acknowledge", "recall"])
      assert.ok(commands.has(command), `${command} appears in activity`);
    for (const item of activity.items) {
      for (const field of Object.keys(item))
        assert.ok(ACTIVITY_FIELDS.has(field), `unexpected field ${field}`);
      if (["dispense", "issuePermit", "report", "acknowledge"].includes(item.command))
        assert.equal(item.orgName, undefined, `${item.command} must not name an organization`);
    }
    const serialized = JSON.stringify([activity, status]);
    for (const value of patientValues)
      assert.ok(!serialized.includes(value), "patient value leaked into ledger feed");
    for (const word of ["commitment", "permit", "nullifier", "severity", "reportDigest", "text"])
      assert.ok(!serialized.includes(`"${word}`), `field ${word} leaked into ledger feed`);
  });
});
