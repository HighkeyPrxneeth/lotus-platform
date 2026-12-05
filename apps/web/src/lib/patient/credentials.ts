/**
 * Everything the patient and guardian apps accept from a QR code or a paste: prescription permits,
 * signed dispense receipts and guardian share handovers. Parsers throw plain-language errors.
 */
import { canonical } from "@lotus/domain/crypto";
import { keccak256 } from "ethers";
import type { PublicFeed, SignedReceipt } from "@/lib/api/types";
import { base64ToBytes, base64UrlToText, textToBase64Url } from "@/lib/encoding";
import { unwrapPermitLink } from "@/lib/console/permit-credential";
import type { GuardianArrangement, VaultPermit, VaultReceipt } from "./vault";
import { TextError } from "@/lib/i18n";

const encoder = new TextEncoder();

/** The JSON object in the text, or null when it is not a JSON object. */
function parseObject(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Something the patient scanned or pasted: a prescription, or a receipt from the pharmacy. */
export type Credential =
  { kind: "permit"; permit: VaultPermit } | { kind: "receipt"; receipt: SignedReceipt };

/** Tells a prescription from a pharmacy receipt, so patients needn't say which one they hold. */
export function readCredential(text: string, network?: string): Credential {
  let value: Record<string, unknown> | null;
  try {
    value = parseObject(unwrapPermitLink(text));
  } catch {
    // The text after "#permit=" was not valid base64, so the link was cut short or changed.
    throw new TextError("errLinkDamaged");
  }
  if (value?.type === "receipt")
    return { kind: "receipt", receipt: value as unknown as SignedReceipt };
  if (value?.permitSecret) return { kind: "permit", permit: parsePermit(value, network) };
  throw new TextError("errNotCredential");
}

/**
 * Checks a prescription credential field by field. The last check hashes the secret: it must give
 * the holderCommit published on the ledger, which proves the secret belongs to this permit.
 */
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
  if (!valid) throw new TextError("errPermitDamaged");
  if (network && value.network !== network) throw new TextError("errPermitNetwork");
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

/**
 * Checks a pharmacy receipt's ECDSA signature against the network's published receipt key. ECDSA
 * (on the P-256 curve) is a digital signature: only the API's private key can make one, and anyone
 * with the public key can check it.
 */
export async function verifyReceipt(record: SignedReceipt, feed: PublicFeed): Promise<void> {
  if (!record.signature || record.network !== feed.network || !feed.receiptKey)
    throw new TextError("errReceiptNetwork");
  // The API signed every field except the signature itself, written as canonical JSON (keys in a
  // fixed order), so the same bytes are produced again here.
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
  if (!valid) throw new TextError("errReceiptSignature");
}

/** Reduces a verified receipt to what the patient needs. The pharmacy stays out of the vault. */
export const keptReceipt = (record: SignedReceipt): VaultReceipt => ({
  id: record.id,
  lotId: record.lotId,
  quantity: record.quantity,
  commitment: record.commitment,
  at: record.at,
});

/**
 * What a patient gives one guardian: one share of the patient's recovery secret. The secret is
 * split three ways so that any two shares recover it and a single share reveals nothing.
 */
export interface GuardianHandover {
  /** Format version. */
  v: 2;
  type: "guardian";
  /** The share itself, as hex. */
  share: string;
  /** The guardian's name as the patient entered it. */
  name: string;
  /** The arrangement this share belongs to. */
  set: string;
  /** When the arrangement was made. */
  at: number;
}

/** The handover for the guardian at this position in the arrangement. */
export function handoverFor(arrangement: GuardianArrangement, position: number): GuardianHandover {
  const guardian = arrangement.guardians[position];
  if (!guardian?.share) throw new TextError("errShareGone");
  return {
    v: 2,
    type: "guardian",
    share: guardian.share,
    name: guardian.name,
    set: arrangement.id,
    at: arrangement.createdAt,
  };
}

/** The share sits in the URL fragment, which browsers never send to a server. */
export const handoverLink = (handover: GuardianHandover, origin: string) =>
  `${origin}/guardian/accept#share=${textToBase64Url(JSON.stringify(handover))}`;

/** Reads a handover from its JSON form or a handover link. */
export function parseHandover(text: string): GuardianHandover {
  const trimmed = text.trim();
  // In a link, the encoded handover follows "#share=" (or "&share=") and uses letters, digits, - and _.
  const fragment = /[#&]share=([\w-]+)/.exec(trimmed)?.[1];
  let value: Record<string, unknown> | null = null;
  try {
    value = parseObject(fragment ? base64UrlToText(fragment) : trimmed);
  } catch {
    // Bad base64 falls through to the plain-language message.
  }
  if (
    value?.type !== "guardian" ||
    typeof value.share !== "string" ||
    !/^0x[0-9a-f]+$/i.test(value.share)
  )
    throw new TextError("errNotShare");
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
  if (first.share === second.share) throw new TextError("errSameShare");
  if (first.set && second.set && first.set !== second.set) throw new TextError("errShareSets");
}
