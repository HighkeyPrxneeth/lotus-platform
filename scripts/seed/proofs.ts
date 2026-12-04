// Anonymous patient answers with real zero-knowledge proofs, built the way a patient's phone
// builds them: a recall acknowledgement, and an adverse-event report with an encrypted narrative.
// A zero-knowledge proof here shows "one of this lot's recorded fills is mine" without saying which.
import {
  constants,
  createCipheriv,
  createPublicKey,
  publicEncrypt,
  randomBytes,
  randomUUID,
} from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import * as snarkjs from "snarkjs";
import { signal, topic } from "@lotus/domain/crypto";
import { commitmentAt, proveMembership } from "@lotus/zk";
import { artifacts } from "@lotus/zk/artifacts";
import type { ApiClient } from "./client.ts";
import type { Patient } from "./world.ts";

interface ProofRequest {
  /** A client with no session: answers go through the API's anonymous relay, signed by nobody. */
  anonymousClient: ApiClient;
  patient: Patient;
  kind: "ack" | "report";
  /** The recall ID for an acknowledgement, the lot ID for a report. */
  subject: string;
  /** The action chosen (ack) or the severity (report). */
  value: number;
  /** For a report: the digest of the encrypted narrative, so the proof covers it too. */
  digest?: string;
}

/**
 * The public feed once the API's sealer has folded this patient's lot into its tree. A fill first
 * waits as "pending"; the seal step adds it to the lot's Merkle tree (a hash tree whose single
 * root summarizes every fill), and only a sealed fill can be proved.
 */
async function sealedFeed(anonymousClient: ApiClient, lotId: string) {
  const deadline = Date.now() + 30_000;
  for (;;) {
    const feed = await anonymousClient.call("/public/feed");
    if (!(feed.pending as { lotId: string }[]).some((leaf) => leaf.lotId === lotId)) return feed;
    if (Date.now() > deadline) throw new Error(`Lot ${lotId} was not sealed in time.`);
    await delay(500);
  }
}

/**
 * A real Groth16 membership proof, built from the public feed the way a patient's browser does.
 * The external nullifier (`topic`) names what is being answered; the proof yields a nullifier, a
 * one-time tag that lets the ledger refuse a second answer from the same patient.
 */
async function proveFromFeed({
  anonymousClient,
  patient,
  kind,
  subject,
  value,
  digest = "",
}: ProofRequest) {
  const feed = await sealedFeed(anonymousClient, patient.lotId);
  const leaves = (feed.leaves as { lotId: string; commitment: string; leafIndex: number }[])
    .filter((leaf) => leaf.lotId === patient.lotId)
    .sort((a, b) => a.leafIndex - b.leafIndex)
    .map((leaf) => leaf.commitment);
  const leafIndex = leaves.indexOf(commitmentAt(patient.secret, 0).toString());
  const proved = await proveMembership({
    snarkjs,
    wasm: artifacts.wasm,
    zkey: artifacts.zkey,
    secret: patient.secret,
    index: 0,
    leaves,
    leafIndex,
    externalNullifier: topic(feed.network, kind, subject),
    signalHash: signal(kind, value, digest),
  });
  return {
    requestId: randomUUID(),
    segment: 0,
    root: proved.root.toString(),
    nullifierHash: proved.nullifierHash.toString(),
    proof: proved.proof,
  };
}

/**
 * Encrypts a narrative to the safety authority's key and submits it with a report proof. The text
 * is sealed with a fresh AES-256-GCM key, and that key is encrypted with the authority's RSA public
 * key (RSA-OAEP), so only the authority can read it.
 */
export async function submitReport(
  anonymousClient: ApiClient,
  patient: Patient,
  severity: number,
  narrative: string,
) {
  const { jwk } = await anonymousClient.call("/public/safety-key");
  const contentKey = randomBytes(32);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", contentKey, iv);
  const sealedText = Buffer.concat([cipher.update(narrative), cipher.final(), cipher.getAuthTag()]);
  const envelope = {
    v: 1,
    key: publicEncrypt(
      {
        key: createPublicKey({ key: jwk, format: "jwk" }),
        oaepHash: "sha256",
        padding: constants.RSA_PKCS1_OAEP_PADDING,
      },
      contentKey,
    ).toString("base64"),
    iv: iv.toString("base64"),
    data: sealedText.toString("base64"),
  };
  const uploaded = await anonymousClient.call("/anonymous/upload", { envelope });
  const proof = await proveFromFeed({
    anonymousClient,
    patient,
    kind: "report",
    subject: patient.lotId,
    value: severity,
    digest: uploaded.digest,
  });
  await anonymousClient.call("/anonymous/report", {
    ...proof,
    lotId: patient.lotId,
    severity,
    reportDigest: uploaded.digest,
    documentId: uploaded.id,
  });
}

/** Acknowledges a recall anonymously. `action` is the patient's answer (1, 2 or 3). */
export async function submitAcknowledgement(
  anonymousClient: ApiClient,
  patient: Patient,
  recallId: string,
  action: 1 | 2 | 3,
) {
  const proof = await proveFromFeed({
    anonymousClient,
    patient,
    kind: "ack",
    subject: recallId,
    value: action,
  });
  await anonymousClient.call("/anonymous/ack", { ...proof, recallId, action });
}
