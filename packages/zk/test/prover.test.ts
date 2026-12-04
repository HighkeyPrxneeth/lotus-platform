/** Real Groth16 proofs against the shipped circuit artifacts and verification key. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { after, test } from "node:test";
import * as snarkjs from "snarkjs";
import { artifacts, loadVerificationKey } from "../src/artifacts.ts";
import { commitmentAt, newPatientSecret, nullifierHash, proveMembership } from "../src/index.ts";

after(async () => {
  // snarkjs keeps a worker-backed curve alive; release it so the test process can exit.
  await (globalThis as { curve_bn128?: { terminate(): Promise<void> } }).curve_bn128?.terminate();
});

test("artifact paths are absolute and point at the shipped files", () => {
  for (const path of Object.values(artifacts)) {
    assert.ok(isAbsolute(path), path);
    assert.ok(existsSync(path), path);
  }
  const verificationKey = loadVerificationKey() as {
    protocol: string;
    curve: string;
    nPublic: number;
  };
  assert.deepEqual(
    [verificationKey.protocol, verificationKey.curve, verificationKey.nPublic],
    ["groth16", "bn128", 4],
  );
  const sha256 = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");
  assert.equal(
    sha256(artifacts.verificationKey),
    "9d95fdfd95ab482cc0508f005cf7d160a2241f5e41f0cd3bd9c2a012e09a98f4",
  );
});

test("a membership proof verifies against the shipped verification key", async () => {
  const secret = newPatientSecret();
  const leaves = [
    commitmentAt(newPatientSecret(), 0),
    commitmentAt(secret, 2),
    commitmentAt(newPatientSecret(), 0),
  ];
  const externalNullifier = 123456789n;
  const signalHash = 987654321n;
  const proved = await proveMembership({
    snarkjs,
    wasm: artifacts.wasm,
    zkey: artifacts.zkey,
    secret,
    index: 2,
    leaves,
    leafIndex: 1,
    externalNullifier,
    signalHash,
  });
  assert.equal(proved.nullifierHash, nullifierHash(secret, externalNullifier));
  assert.deepEqual(proved.publicSignals, [
    proved.root.toString(),
    proved.nullifierHash.toString(),
    externalNullifier.toString(),
    signalHash.toString(),
  ]);
  const verificationKey = loadVerificationKey();
  assert.equal(
    await snarkjs.groth16.verify(verificationKey, proved.publicSignals, proved.proof),
    true,
  );
  const tampered = [...proved.publicSignals];
  tampered[3] = "987654322";
  assert.equal(await snarkjs.groth16.verify(verificationKey, tampered, proved.proof), false);
});

test("the circuit refuses a secret that is not behind the claimed leaf", async () => {
  const leaves = [commitmentAt(newPatientSecret(), 0), commitmentAt(newPatientSecret(), 0)];
  await assert.rejects(
    proveMembership({
      snarkjs,
      wasm: artifacts.wasm,
      zkey: artifacts.zkey,
      secret: newPatientSecret(),
      index: 0,
      leaves,
      leafIndex: 0,
      externalNullifier: 1n,
      signalHash: 1n,
    }),
  );
});
