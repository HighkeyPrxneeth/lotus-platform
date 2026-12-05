/**
 * Anonymous signals. A Groth16 proof shows that the sender owns some commitment in a recalled lot
 * without saying which one; the nullifier stops the same secret from signaling twice on a topic.
 * Proving happens in a worker on this device and submissions go through the cookie-free relay.
 *
 * Groth16 is a zero-knowledge proof system: the proof convinces the ledger that a statement is
 * true while revealing nothing else. The nullifier is a one-time tag computed from the patient's
 * secret and the topic (this recall, or this lot): the same patient always produces the same tag
 * for the same topic, so a second signal is spotted without learning who sent either.
 */
import { LotMerkleTree, nullifierHash } from "@lotus/zk";
import { signal, topic } from "@lotus/domain/crypto";
import { isApiError } from "@/lib/api/client";
import { getSafetyKey, submitAnonymous, uploadAnonymousReport } from "@/lib/api/endpoints";
import type { AnonymousUpload, PublicFeed } from "@/lib/api/types";
import { bytesToBase64 } from "@/lib/encoding";
import type { MatchedLeaf } from "./recalls";
import type { Wallet } from "./vault";
import { TextError } from "@/lib/i18n";

export type ProofKind = "ack" | "report";

/** What a proof needs: the circuit's inputs, plus the public values the relay payload repeats. */
interface MembershipInput {
  input: Record<string, string | string[]>;
  root: string;
  nullifierHash: string;
  /** The recall id for an acknowledgement, the lot id for a report. */
  scope: string;
}

/**
 * The circuit input for one signal: a path through the lot tree recomputed from public leaves. The
 * path is the list of neighbor hashes from the patient's leaf up to the root (the lot tree's single
 * top hash), which lets the circuit check the leaf is in the tree without the verifier learning
 * which leaf it is.
 */
function membershipInput(
  wallet: Wallet,
  record: MatchedLeaf,
  feed: PublicFeed,
  kind: ProofKind,
  value: number,
  digest = "",
): MembershipInput {
  const leaves = feed.leaves
    .filter((leaf) => leaf.lotId === record.lotId && leaf.segment === record.segment)
    .sort((a, b) => a.leafIndex - b.leafIndex)
    .map((leaf) => leaf.commitment);
  const path = new LotMerkleTree(leaves).path(record.leafIndex!);
  // An acknowledgement counts once per recall; a report counts once per lot.
  const scope =
    kind === "ack"
      ? feed.recalls.find((recall) => recall.lotId === record.lotId)?.id
      : record.lotId;
  if (!scope) throw new TextError("errNoRecall");
  const external = topic(feed.network, kind, scope);
  const nullifier = nullifierHash(wallet.secret, external).toString();
  return {
    root: path.root.toString(),
    nullifierHash: nullifier,
    scope,
    input: {
      root: path.root.toString(),
      nullifierHash: nullifier,
      externalNullifier: external,
      signalHash: signal(kind, value, digest),
      secret: wallet.secret,
      index: String(record.index),
      depth: String(path.depth),
      pathElements: path.pathElements.map(String),
      pathIndices: path.pathIndices.map(String),
    },
  };
}

/**
 * Runs the prover in a fresh worker (see prover.worker.ts) and closes the worker once it answers,
 * which frees the memory proving used. Any failure becomes one plain-language error.
 */
function prove(input: Record<string, string | string[]>): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./prover.worker.ts", import.meta.url), { type: "module" });
    const finish = (settle: () => void) => {
      worker.terminate();
      settle();
    };
    worker.onmessage = ({ data }: MessageEvent<{ proof?: Record<string, unknown> }>) =>
      finish(() => (data.proof ? resolve(data.proof) : reject(new TextError("errProofFailed"))));
    worker.onerror = () => finish(() => reject(new TextError("errProofFailed")));
    worker.postMessage({
      input,
      wasm: `${location.origin}/zk/lotus_membership.wasm`,
      zkey: `${location.origin}/zk/lotus_final.zkey`,
    });
  });
}

/** Builds the relay payload. The request id is fixed here, so a retry cannot record twice. */
export async function membership(
  wallet: Wallet,
  record: MatchedLeaf,
  feed: PublicFeed,
  kind: ProofKind,
  value: number,
  digest = "",
): Promise<Record<string, unknown>> {
  const prepared = membershipInput(wallet, record, feed, kind, value, digest);
  return {
    proof: await prove(prepared.input),
    root: prepared.root,
    nullifierHash: prepared.nullifierHash,
    segment: record.segment,
    lotId: record.lotId,
    // An acknowledgement names the recall and the action taken; a report its severity and digest.
    ...(kind === "ack"
      ? { recallId: prepared.scope, action: value }
      : { severity: value, reportDigest: digest }),
    requestId: crypto.randomUUID(),
  };
}

/**
 * Encrypts a side-effect report to the safety authority's key and uploads it anonymously. RSA can
 * encrypt only a few hundred bytes, so the report is encrypted with a fresh AES key, and that key
 * is encrypted with the authority's RSA public key (RSA-OAEP). Only the authority can open it.
 */
export async function encryptedReport(text: string): Promise<AnonymousUpload> {
  const { jwk } = await getSafetyKey();
  const recipient = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["encrypt"],
  );
  const aes = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    aes,
    new TextEncoder().encode(text),
  );
  const raw = await crypto.subtle.exportKey("raw", aes);
  const key = await crypto.subtle.encrypt("RSA-OAEP", recipient, raw);
  return uploadAnonymousReport({
    v: 1,
    key: bytesToBase64(new Uint8Array(key)),
    iv: bytesToBase64(iv),
    data: bytesToBase64(new Uint8Array(data)),
  });
}

/** "duplicate" means this patient already sent this signal; it is not an error for the patient. */
export type SubmitResult =
  { status: "accepted"; result: Record<string, unknown> } | { status: "duplicate" };

/** The nullifier check is the ledger's: an earlier signal from this secret comes back as a 409. */
export async function submitSignal(
  kind: ProofKind,
  payload: Record<string, unknown>,
): Promise<SubmitResult> {
  try {
    const { result } = await submitAnonymous(kind, payload);
    return { status: "accepted", result };
  } catch (error) {
    if (isApiError(error) && error.code === "ALREADY_SUBMITTED") return { status: "duplicate" };
    throw error;
  }
}
