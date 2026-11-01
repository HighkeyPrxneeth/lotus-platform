/**
 * Everything the patient and guardian apps accept from a QR code or a paste: prescription permits,
 * signed dispense receipts and guardian share handovers. Parsers throw plain-language errors.
 */
import { canonical } from "@lotus/domain/crypto";
import { keccak256 } from "ethers";
import type { PublicFeed, SignedReceipt } from "./api/types";
import { base64ToBytes, bytesToBase64 } from "./encoding";
import { unwrapPermitLink } from "./permit-credential";
import type { GuardianArrangement, VaultPermit, VaultReceipt } from "./vault";

const encoder = new TextEncoder();

function parseObject(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export type Credential =
  | { kind: "permit"; permit: VaultPermit }
  | { kind: "receipt"; receipt: SignedReceipt };

/** Tells a prescription from a pharmacy receipt, so patients needn't say which one they hold. */
export function readCredential(text: string, network?: string): Credential {
  let value: Record<string, unknown> | null;
  try {
    value = parseObject(unwrapPermitLink(text));
  } catch {
    throw new Error("This prescription link is damaged or incomplete.");
  }
  if (value?.type === "receipt") return { kind: "receipt", receipt: value as unknown as SignedReceipt };
  if (value?.permitSecret) return { kind: "permit", permit: parsePermit(value, network) };
  throw new Error("This isn't a LOTUS prescription or pharmacy receipt.");
}

function parsePermit(value: Record<string, unknown>, network?: string): VaultPermit {
  const { id, code, namespace, quantity, expiry, permitSecret, holderCommit } = value;
  const valid =
    value.v === 2 &&
    typeof id === "string" &&
    typeof code === "string" &&
    typeof namespace === "string" &&
    typeof quantity === "string" &&
    typeof expiry === "number" &&
    typeof permitSecret === "string" &&
    /^0x[0-9a-fA-F]{64}$/.test(permitSecret) &&
    typeof value.network === "string" &&
    typeof holderCommit === "string" &&
    keccak256(permitSecret) === holderCommit.toLowerCase();
  if (!valid) throw new Error("This prescription code is damaged or incomplete.");
  if (network && value.network !== network)
    throw new Error("This prescription belongs to a different LOTUS network.");
  return {
    id,
    code,
    namespace,
    quantity,
    expiry,
    permitSecret,
    holderCommit,
    network: value.network as string,
  };
}

/** Checks a pharmacy receipt's ECDSA signature against the network's published receipt key. */
export async function verifyReceipt(record: SignedReceipt, feed: PublicFeed): Promise<void> {
  if (!record.signature || record.network !== feed.network || !feed.receiptKey)
    throw new Error("This receipt is unsigned or belongs to a different LOTUS network.");
  const { signature, ...content } = record;
  let valid = false;
  try {
    const key = await crypto.subtle.importKey(
      "jwk",
      feed.receiptKey,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    valid = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      base64ToBytes(signature),
      encoder.encode(canonical(content)),
    );
  } catch {
    // A malformed signature is simply not a valid one.
  }
  if (!valid)
    throw new Error(
      "This receipt failed its signature check, so it may have been altered. Ask the pharmacy for a fresh copy.",
    );
}

/** Reduces a verified receipt to what the patient needs. The pharmacy stays out of the vault. */
export const keptReceipt = (record: SignedReceipt): VaultReceipt => ({
  id: record.id,
  lotId: record.lotId,
  quantity: record.quantity,
  commitment: record.commitment,
  leafIndex: record.leafIndex,
  segment: record.segment,
  at: record.at,
});

export interface GuardianHandover {
  v: 2;
  type: "guardian";
  share: string;
  name: string;
  /** The arrangement this share belongs to. */
  set: string;
  /** When the arrangement was made. */
  at: number;
}

export function handoverFor(arrangement: GuardianArrangement, position: number): GuardianHandover {
  const guardian = arrangement.guardians[position];
  if (!guardian?.share) throw new Error("This share is no longer on this device.");
  return {
    v: 2,
    type: "guardian",
    share: guardian.share,
    name: guardian.name,
    set: arrangement.id,
    at: arrangement.createdAt,
  };
}

const toBase64Url = (text: string) =>
  bytesToBase64(encoder.encode(text))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

const fromBase64Url = (text: string) =>
  new TextDecoder().decode(base64ToBytes(text.replaceAll("-", "+").replaceAll("_", "/")));

/** The share sits in the URL fragment, which browsers never send to a server. */
export const handoverLink = (handover: GuardianHandover, origin: string) =>
  `${origin}/guardian/accept#share=${toBase64Url(JSON.stringify(handover))}`;

/** Reads a handover from its JSON form or a handover link. */
export function parseHandover(text: string): GuardianHandover {
  const trimmed = text.trim();
  const fragment = /[#&]share=([\w-]+)/.exec(trimmed)?.[1];
  let value: Record<string, unknown> | null = null;
  try {
    value = parseObject(fragment ? fromBase64Url(fragment) : trimmed);
  } catch {
    // Bad base64 falls through to the plain-language message.
  }
  if (
    value?.type !== "guardian" ||
    typeof value.share !== "string" ||
    !/^0x[0-9a-f]+$/i.test(value.share)
  )
    throw new Error("This isn't a LOTUS guardian share.");
  return {
    v: 2,
    type: "guardian",
    share: value.share,
    name: typeof value.name === "string" ? value.name : "",
    set: typeof value.set === "string" ? value.set : "",
    at: typeof value.at === "number" ? value.at : 0,
  };
}

/** Two shares of different arrangements combine into garbage, so say so before trying. */
export function checkSharePair(first: GuardianHandover, second: GuardianHandover) {
  if (first.share === second.share)
    throw new Error("Both shares are the same. Ask a second guardian.");
  if (first.set && second.set && first.set !== second.set)
    throw new Error(
      "These shares come from different guardian arrangements. Use two from the same one.",
    );
}
