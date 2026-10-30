import { commitmentAt } from "@lotus/zk";
import { canonical, topic } from "@lotus/domain/crypto";
import { describe, expect, it } from "vitest";
import { matching, type Wallet } from "./vault";

const wallet: Wallet = {
  version: 2,
  secret: "123456789",
  nextIndex: 3,
  issuedIndices: [0, 2],
  permits: [],
  guardianShares: [],
  guardianNames: [],
  language: "en",
  createdAt: 0,
};

describe("vault recall matching", () => {
  it("finds only this patient's commitments in the public feed, on-device", () => {
    const mine = commitmentAt(wallet.secret, 2).toString();
    const unissued = commitmentAt(wallet.secret, 1).toString();
    const leaves = [
      { lotId: "0xa", commitment: mine, leafIndex: 4, segment: 0 },
      { lotId: "0xa", commitment: unissued, leafIndex: 5, segment: 0 },
      { lotId: "0xb", commitment: "42", leafIndex: 0, segment: 0 },
    ];
    expect(matching(wallet, { leaves })).toEqual([{ ...leaves[0], index: 2 }]);
  });

  it("uses the shared proof topic and canonical encoding from the domain package", () => {
    expect(topic("net", "ack", "recall-1")).toMatch(/^\d+$/);
    expect(canonical({ b: 1, a: [2, { d: 3, c: 4 }] })).toBe('{"a":[2,{"c":4,"d":3}],"b":1}');
  });
});
