/** Recall matching: everything here runs on the device, against the public feed. */
import { commitmentAt } from "@lotus/zk";
import type { PublicFeed, PublicLot, PublicRecall } from "@/lib/api/types";
import type { VaultReceipt, Wallet } from "./vault";

/** Consecutive unknown indices to try past the last one known, like wallet address discovery. */
const DISCOVERY_GAP = 20;

/** One of the patient's fills. `leafIndex` and `segment` appear once the fill has been sealed. */
export interface MatchedLeaf {
  lotId: string;
  commitment: string;
  index: number;
  leafIndex?: number;
  segment?: number;
}

/** Whether a proof can be sent for a fill yet, and why not if it can't. */
export type Readiness =
  { state: "ready" } | { state: "sealing" } | { state: "small"; records: number; floor: number };

/** Mirrors the ledger's rule, so the patient hears why before spending time on a proof. */
export function readiness(
  record: MatchedLeaf,
  feed: Pick<PublicFeed, "leaves" | "anonymityFloor">,
): Readiness {
  if (record.leafIndex === undefined) return { state: "sealing" };
  const records = feed.leaves.filter(
    (leaf) => leaf.lotId === record.lotId && leaf.segment === record.segment,
  ).length;
  return records < feed.anonymityFloor
    ? { state: "small", records, floor: feed.anonymityFloor }
    : { state: "ready" };
}

/** A feed saved for offline use may carry no pending list. */
type FillFeed = Pick<PublicFeed, "leaves"> & Partial<Pick<PublicFeed, "pending">>;

const everyFill = ({ leaves, pending = [] }: FillFeed) => [...leaves, ...pending];

/** Finds this patient's dispense records in the public feed, entirely on-device. */
export function matching(wallet: Wallet, feed: FillFeed): MatchedLeaf[] {
  const commitments = new Map<string, number>();
  for (const index of wallet.issuedIndices)
    commitments.set(commitmentAt(wallet.secret, index).toString(), index);
  return everyFill(feed)
    .filter((leaf) => commitments.has(leaf.commitment))
    .map((leaf) => ({ ...leaf, index: commitments.get(leaf.commitment)! }));
}

/**
 * Commitments derive from the secret, so fills that a stale backup never heard of can be found
 * again by trying indices. Returns the same wallet object when there is nothing new.
 */
export function discover(wallet: Wallet, feed: FillFeed): Wallet {
  const known = new Set(wallet.issuedIndices);
  const recorded = new Set(everyFill(feed).map((leaf) => leaf.commitment));
  const found: number[] = [];
  let end = wallet.nextIndex + DISCOVERY_GAP;
  for (let index = 0; index < end; index++) {
    if (known.has(index) || !recorded.has(commitmentAt(wallet.secret, index).toString())) continue;
    found.push(index);
    end = Math.max(end, index + 1 + DISCOVERY_GAP);
  }
  if (!found.length) return wallet;
  return {
    ...wallet,
    issuedIndices: [...wallet.issuedIndices, ...found].sort((a, b) => a - b),
    nextIndex: Math.max(wallet.nextIndex, Math.max(...found) + 1),
  };
}

export interface AffectedRecall {
  recall: PublicRecall;
  lot: PublicLot | undefined;
  /** The patient's own records in the recalled lot. Any one of them can back a proof. */
  records: MatchedLeaf[];
}

/** Published recalls that matched nothing on this device, newest first. */
export const publicNotices = (feed: Pick<PublicFeed, "recalls">, affected: AffectedRecall[] = []) =>
  feed.recalls
    .filter(({ id }) => !affected.some(({ recall }) => recall.id === id))
    .sort((a, b) => b.issuedAt - a.issuedAt);

/** Recalls are per lot: a recall of lot A concerns lot-A records and nothing else. */
export function affectedRecalls(
  mine: MatchedLeaf[],
  feed: Pick<PublicFeed, "recalls" | "lots">,
): AffectedRecall[] {
  return feed.recalls.flatMap((recall) => {
    const records = mine.filter((record) => record.lotId === recall.lotId);
    if (!records.length) return [];
    return [{ recall, lot: feed.lots.find((lot) => lot.id === recall.lotId), records }];
  });
}

export interface Medicine {
  record: MatchedLeaf;
  lot: PublicLot | undefined;
  receipt: VaultReceipt | undefined;
  recall: PublicRecall | undefined;
}

/** The patient's received medicines, newest fill first. */
export function medicines(
  wallet: Wallet,
  mine: MatchedLeaf[],
  feed: Pick<PublicFeed, "recalls" | "lots">,
): Medicine[] {
  return mine
    .map((record) => ({
      record,
      lot: feed.lots.find((lot) => lot.id === record.lotId),
      receipt: wallet.receipts.find((receipt) => receipt.commitment === record.commitment),
      recall: feed.recalls.find((recall) => recall.lotId === record.lotId),
    }))
    .sort((a, b) => b.record.index - a.record.index);
}
