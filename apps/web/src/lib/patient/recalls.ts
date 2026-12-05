/**
 * Recall matching: everything here runs on the device, against the public feed. The patient's
 * secret regenerates every commitment the patient's fills recorded, so the app can pick out its
 * own fills among everyone's without the server ever learning which ones they are.
 */
import { commitmentAt } from "@lotus/zk";
import type { PublicFeed, PublicLot, PublicRecall } from "@/lib/api/types";
import type { VaultReceipt, Wallet } from "./vault";

/**
 * How many unused indexes in a row to try past the last one known before giving up (the same idea
 * crypto wallets use to find their addresses again after a restore).
 */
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
type Readiness =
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

/** Sealed fills (already in a lot tree) and fills still waiting to be sealed, together. */
const everyFill = ({ leaves, pending = [] }: FillFeed) => [...leaves, ...pending];

/** Finds this patient's dispense records in the public feed, entirely on-device. */
export function matching(wallet: Wallet, feed: FillFeed): MatchedLeaf[] {
  // Each commitment this patient has handed out, mapped back to its index.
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
  // Search up to DISCOVERY_GAP past the last index in use; each find pushes the limit further.
  let end = wallet.nextIndex + DISCOVERY_GAP;
  for (let index = 0; index < end; index++) {
    if (known.has(index)) continue;
    const commitment = commitmentAt(wallet.secret, index).toString();
    if (!recorded.has(commitment)) continue;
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

/** One fill as the Medicines screen shows it, with whatever is known about its lot. */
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
