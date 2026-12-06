// Patient secrets, commitments, nullifiers, recall matching and permit credentials.
import assert from "node:assert/strict";
import { test } from "node:test";
import { keccak256 } from "ethers";
import { poseidon2 } from "poseidon-lite";
import {
  commitmentAt,
  counterQrPayload,
  matchRecalls,
  newPatientSecret,
  newPermit,
  nonceAt,
  nullifierHash,
  randomFieldElement,
  SNARK_SCALAR_FIELD,
  toHex32,
} from "../src/index.ts";

test("commitments derive deterministically from the secret and dispense index", () => {
  const secret = newPatientSecret();
  assert.equal(nonceAt(secret, 4), poseidon2([secret, 4n]));
  assert.equal(commitmentAt(secret, 4), poseidon2([secret, nonceAt(secret, 4)]));
  assert.equal(commitmentAt(secret, 4), commitmentAt(secret.toString(), "4"));
  assert.notEqual(commitmentAt(secret, 4), commitmentAt(secret, 5));
  assert.notEqual(commitmentAt(secret, 4), commitmentAt(newPatientSecret(), 4));
});

test("nullifiers are one per patient per topic", () => {
  const secret = newPatientSecret();
  assert.equal(nullifierHash(secret, 7n), nullifierHash(secret, "7"));
  assert.notEqual(nullifierHash(secret, 7n), nullifierHash(secret, 8n));
  assert.notEqual(nullifierHash(secret, 7n), nullifierHash(newPatientSecret(), 7n));
});

test("random field elements stay below the field order", () => {
  for (let i = 0; i < 50; i++) assert.ok(randomFieldElement() < SNARK_SCALAR_FIELD);
  assert.equal(toHex32(255n), "0x" + "0".repeat(62) + "ff");
});

test("random field elements cover the whole field, not only values below 2^248", () => {
  // About 98% of the field lies at or above 2^248, so 300 draws all below it would be a fluke
  // with odds far below 1 in 10^500.
  const draws = Array.from({ length: 300 }, () => randomFieldElement());
  assert.ok(draws.some((value) => value >= 2n ** 248n));
  assert.ok(draws.every((value) => value >= 0n && value < SNARK_SCALAR_FIELD));
});

test("matchRecalls finds only the patient's recalled dispenses", () => {
  const me = newPatientSecret();
  const other = newPatientSecret();
  const events = [
    { commitment: commitmentAt(me, 0), lotKey: "0xA" },
    { commitment: commitmentAt(other, 0), lotKey: "0xA" },
    { commitment: commitmentAt(me, 1), lotKey: "0xB" },
  ];
  const { myDispenses, affected, nextIndex } = matchRecalls(me, events, new Set(["0xA"]));
  assert.equal(myDispenses.length, 2);
  assert.equal(affected.length, 1);
  assert.equal(affected[0]?.lotKey, "0xA");
  assert.equal(nextIndex, 2);
});

test("matchRecalls scans past gaps up to the gap limit", () => {
  const me = newPatientSecret();
  const events = [
    { commitment: commitmentAt(me, 0).toString() },
    { commitment: commitmentAt(me, 15).toString() },
  ];
  assert.equal(matchRecalls(me, events, new Set(), 20).nextIndex, 16);
  assert.equal(matchRecalls(me, events, new Set(), 10).nextIndex, 1);
  assert.equal(matchRecalls(me, [], new Set()).nextIndex, 0);
});

test("permits commit to a single-use secret; the counter QR carries no patient secret", () => {
  const { permitSecret, holderCommit } = newPermit();
  assert.match(permitSecret, /^0x[0-9a-f]{64}$/);
  assert.equal(holderCommit, keccak256(permitSecret));
  assert.notEqual(newPermit().permitSecret, permitSecret);

  const secret = newPatientSecret();
  const payload = JSON.parse(counterQrPayload({ secret, index: 3, permitId: 12, permitSecret }));
  assert.deepEqual(payload, {
    v: 1,
    permitId: "12",
    permitSecret,
    commitment: commitmentAt(secret, 3).toString(),
  });
  assert.ok(!JSON.stringify(payload).includes(secret.toString()));
});
