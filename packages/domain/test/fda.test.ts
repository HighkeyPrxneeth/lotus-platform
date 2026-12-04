/** Reading lot numbers, recall classes and product codes out of openFDA enforcement records. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { CLASSIFICATION, eventNdc, parseLotNumbers } from "@lotus/domain/fda";

test("parses lot numbers out of openFDA code_info text", () => {
  assert.deepEqual(parseLotNumbers("Lot #: 22A123, Exp 12/24; Lot 22A124, Exp 01/25"), [
    "22A123",
    "22A124",
  ]);
  assert.deepEqual(parseLotNumbers("Lot Number: TB23K118, exp. 11/2026"), ["TB23K118"]);
  assert.deepEqual(parseLotNumbers("Lot No. OT2405X"), ["OT2405X"]);
  assert.deepEqual(parseLotNumbers("All lots within expiry"), []);
});

test("deduplicates, caps and tolerates missing text", () => {
  assert.deepEqual(parseLotNumbers("Lot 1A1, lot 1a1, Lot 2B2-", 5), ["1A1", "2B2"]);
  assert.deepEqual(parseLotNumbers("Lot AA1 Lot BB2 Lot CC3", 2), ["AA1", "BB2"]);
  assert.deepEqual(parseLotNumbers(undefined), []);
});

test("maps enforcement events to a classification and an NDC", () => {
  assert.equal(CLASSIFICATION["Class II"], 2);
  assert.equal(eventNdc({ recall_number: "D-1-2026", product_ndc: ["0093-4155"] }), "0093-4155");
  assert.equal(eventNdc({ recall_number: "D-1-2026" }), "FDA-D-1-2026");
});
