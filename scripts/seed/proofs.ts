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
  relay: ApiClient;
  patient: Patient;
  kind: "ack" | "report";
  subject: string;
  value: number;
  digest?: string;
}

/** The feed once the API's sealer has folded this patient's lot into its tree. */
async function sealedFeed(relay: ApiClient, lotId: string) {
  const deadline = Date.now() + 30_000;
  for (;;) {
    const feed = await relay.call("/public/feed");
    if (!(feed.pending as { lotId: string }[]).some((leaf) => leaf.lotId === lotId)) return feed;
    if (Date.now() > deadline) throw new Error(`Lot ${lotId} was not sealed in time.`);
    await delay(500);
  }
}

/** A real Groth16 membership proof, built from the public feed the way a patient's browser does. */
async function prove({ relay, patient, kind, subject, value, digest = "" }: ProofRequest) {
  const feed = await sealedFeed(relay, patient.lotId);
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

/** Encrypts a narrative to the safety key and submits it with a report proof. */
export async function submitReport(
  relay: ApiClient,
  patient: Patient,
  severity: number,
  narrative: string,
) {
  const { jwk } = await relay.call("/public/safety-key");
  const key = randomBytes(32);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(narrative), cipher.final(), cipher.getAuthTag()]);
  const envelope = {
    v: 1,
    key: publicEncrypt(
      {
        key: createPublicKey({ key: jwk, format: "jwk" }),
        oaepHash: "sha256",
        padding: constants.RSA_PKCS1_OAEP_PADDING,
      },
      key,
    ).toString("base64"),
    iv: iv.toString("base64"),
    data: data.toString("base64"),
  };
  const uploaded = await relay.call("/anonymous/upload", { envelope });
  const proof = await prove({
    relay,
    patient,
    kind: "report",
    subject: patient.lotId,
    value: severity,
    digest: uploaded.digest,
  });
  await relay.call("/anonymous/report", {
    ...proof,
    lotId: patient.lotId,
    severity,
    reportDigest: uploaded.digest,
    documentId: uploaded.id,
  });
}

export async function submitAcknowledgement(
  relay: ApiClient,
  patient: Patient,
  recallId: string,
  action: 1 | 2 | 3,
) {
  const proof = await prove({ relay, patient, kind: "ack", subject: recallId, value: action });
  await relay.call("/anonymous/ack", { ...proof, recallId, action });
}
