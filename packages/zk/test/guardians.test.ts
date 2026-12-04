/** Splitting the patient secret among guardians and recovering it from enough shares. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { newPatientSecret, recoverSecret, splitSecret } from "../src/index.ts";

test("any two of three guardian shares recover the patient secret", async () => {
  const secret = newPatientSecret();
  const shares = await splitSecret(secret);
  assert.equal(shares.length, 3);
  const [device, pharmacy, prescriber] = shares as [string, string, string];
  assert.equal(await recoverSecret([pharmacy, prescriber]), secret);
  assert.equal(await recoverSecret([device, prescriber]), secret);
  assert.equal(await recoverSecret([device, pharmacy]), secret);
});

test("a single share reveals nothing usable", async () => {
  const secret = newPatientSecret();
  const [share] = await splitSecret(secret);
  await assert.rejects(recoverSecret([share!]));
});

test("custom share counts and thresholds are honored", async () => {
  const secret = newPatientSecret();
  const shares = await splitSecret(secret, { shares: 5, threshold: 3 });
  assert.equal(shares.length, 5);
  assert.equal(await recoverSecret(shares.slice(2)), secret);
  assert.notEqual(await recoverSecret(shares.slice(0, 2)), secret);
});
