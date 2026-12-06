// Tests for on-device recall matching: finding this patient's fills, when a proof can be sent, and
// which recalls affect the patient.
import { commitmentAt } from "@lotus/zk";
import { describe, expect, it } from "vitest";
import type { PublicFeed, PublicLot, PublicRecall } from "@/lib/api/types";
import {
  affectedRecalls,
  discover,
  matching,
  medicines,
  publicNotices,
  readiness,
} from "./recalls";
import { newWallet, type Wallet } from "./vault";

const wallet: Wallet = { ...newWallet(), secret: "123456789", nextIndex: 3, issuedIndices: [0, 2] };
const commitment = (index: number, secret = wallet.secret) =>
  commitmentAt(secret, index).toString();

const lot = (id: string, recallId?: string): PublicLot => ({
  id,
  name: `Medicine ${id}`,
  code: "0002-1433-80",
  namespace: "NDC",
  lotNumber: id.toUpperCase(),
  expiry: 4_000_000_000,
  registeredAt: 0,
  manufacturer: "Maker",
  ...(recallId ? { recallId } : {}),
});

const recall = (id: string, lotId: string): PublicRecall => ({
  id,
  lotId,
  classification: 2,
  reason: "Particulate matter",
  instructions: "Contact your pharmacy.",
  issuedAt: 0,
});

describe("fills waiting to be sealed", () => {
  const pending = [{ lotId: "a", commitment: commitment(0) }];
  const leaf = (leafIndex: number) => ({
    lotId: "a",
    commitment: `${leafIndex}`,
    leafIndex,
    segment: 0,
  });

  it("matches a pending fill, so a recall still reaches the patient before it is sealed", () => {
    const feed = { leaves: [], pending, recalls: [recall("r1", "a")], lots: [lot("a", "r1")] };
    const mine = matching(wallet, feed);
    expect(mine).toEqual([{ ...pending[0], index: 0 }]);
    expect(affectedRecalls(mine, feed)).toHaveLength(1);
  });

  it("finds a restored patient's pending fill", () => {
    const restored = { ...wallet, nextIndex: 0, issuedIndices: [] };
    expect(discover(restored, { leaves: [], pending }).issuedIndices).toEqual([0]);
  });

  it("tolerates a saved feed with no pending list", () => {
    expect(matching(wallet, { leaves: [] })).toEqual([]);
  });

  it("holds a proof until the fill is sealed", () => {
    const record = { ...pending[0]!, index: 0 };
    expect(readiness(record, { leaves: [], anonymityFloor: 5 })).toEqual({ state: "sealing" });
  });

  it("holds a proof while the segment is below the floor, and counts only that lot", () => {
    const record = { lotId: "a", commitment: "0", index: 0, leafIndex: 0, segment: 0 };
    const four = [0, 1, 2, 3].map(leaf);
    const other = { lotId: "b", commitment: "9", leafIndex: 0, segment: 0 };
    expect(readiness(record, { leaves: [...four, other], anonymityFloor: 5 })).toEqual({
      state: "small",
      records: 4,
      floor: 5,
    });
    expect(readiness(record, { leaves: [...four, leaf(4)], anonymityFloor: 5 })).toEqual({
      state: "ready",
    });
  });
});

describe("recall matching", () => {
  it("finds only this patient's commitments in the public feed, on-device", () => {
    const leaves = [
      { lotId: "a", commitment: commitment(2), leafIndex: 4, segment: 0 },
      { lotId: "a", commitment: commitment(1), leafIndex: 5, segment: 0 },
      { lotId: "b", commitment: "42", leafIndex: 0, segment: 0 },
    ];
    expect(matching(wallet, { leaves })).toEqual([{ ...leaves[0], index: 2 }]);
  });

  it("a recall of lot A affects lot-A records only", () => {
    const leaves = [
      { lotId: "a", commitment: commitment(0), leafIndex: 0, segment: 0 },
      { lotId: "b", commitment: commitment(2), leafIndex: 0, segment: 0 },
      { lotId: "a", commitment: commitment(1, "999"), leafIndex: 1, segment: 0 },
    ];
    const feed = { lots: [lot("a", "r-a"), lot("b")], recalls: [recall("r-a", "a")], leaves };
    const mine = matching(wallet, feed);
    expect(mine.map((record) => record.lotId).sort()).toEqual(["a", "b"]);
    const affected = affectedRecalls(mine, feed);
    expect(affected).toHaveLength(1);
    expect(affected[0]?.lot?.id).toBe("a");
    expect(affected[0]?.records.map((record) => record.commitment)).toEqual([commitment(0)]);
  });

  it("isn't affected by a recall of a lot this patient never received", () => {
    const feed = {
      lots: [lot("a", "r-a"), lot("b")],
      recalls: [recall("r-a", "a")],
      leaves: [
        { lotId: "b", commitment: commitment(0), leafIndex: 0, segment: 0 },
        { lotId: "a", commitment: commitment(0, "777"), leafIndex: 0, segment: 0 },
      ],
    };
    expect(affectedRecalls(matching(wallet, feed), feed)).toEqual([]);
  });

  it("joins records with their lot, receipt and recall, newest first", () => {
    const leaves = [
      { lotId: "a", commitment: commitment(0), leafIndex: 0, segment: 0 },
      { lotId: "b", commitment: commitment(2), leafIndex: 0, segment: 0 },
    ];
    const feed = { lots: [lot("a", "r-a"), lot("b")], recalls: [recall("r-a", "a")], leaves };
    const receipt = {
      id: "receipt",
      lotId: "a",
      quantity: "30",
      commitment: commitment(0),
      leafIndex: 0,
      segment: 0,
      at: 100,
    };
    const list = medicines({ ...wallet, receipts: [receipt] }, matching(wallet, feed), feed);
    expect(list.map((item) => item.lot?.id)).toEqual(["b", "a"]);
    expect(list[1]?.recall?.id).toBe("r-a");
    expect(list[1]?.receipt?.id).toBe("receipt");
    expect(list[0]?.receipt).toBeUndefined();
  });
});

describe("public notices", () => {
  const recall = (id: string, issuedAt: number) =>
    ({ id, lotId: id, classification: 1, reason: "", instructions: "", issuedAt }) as PublicRecall;

  it("lists every recall newest first, without changing the feed", () => {
    const recalls = [recall("older", 1), recall("newer", 2)];
    expect(publicNotices({ recalls }).map(({ id }) => id)).toEqual(["newer", "older"]);
    expect(recalls[0]!.id).toBe("older");
  });

  it("leaves out recalls already shown as affecting this patient", () => {
    const recalls = [recall("mine", 1), recall("other", 2)];
    const affected = [{ recall: recalls[0]!, lot: undefined, records: [] }];
    expect(publicNotices({ recalls }, affected).map(({ id }) => id)).toEqual(["other"]);
  });
});

describe("discovery after a stale restore", () => {
  it("finds fills past the known indices and moves the next index beyond them", () => {
    const stale = { ...wallet, nextIndex: 1, issuedIndices: [0] };
    const leaves = [
      { lotId: "a", commitment: commitment(0), leafIndex: 0, segment: 0 },
      { lotId: "a", commitment: commitment(6), leafIndex: 1, segment: 0 },
      { lotId: "a", commitment: commitment(24), leafIndex: 2, segment: 0 },
    ];
    const next = discover(stale, { leaves } as PublicFeed);
    expect(next.issuedIndices).toEqual([0, 6, 24]);
    expect(next.nextIndex).toBe(25);
  });

  it("returns the same wallet when there is nothing new", () => {
    const leaves = [{ lotId: "a", commitment: commitment(0), leafIndex: 0, segment: 0 }];
    expect(discover(wallet, { leaves })).toBe(wallet);
  });
});
