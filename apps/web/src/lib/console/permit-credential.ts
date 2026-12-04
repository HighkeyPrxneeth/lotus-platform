import { base64UrlToText, textToBase64Url } from "@/lib/encoding";
import type { Permit } from "@/lib/api/types";

/**
 * The credential a patient imports into their vault. It holds the permit secret, so it only ever
 * travels from the prescriber's screen to the patient: as a QR code, or as a link whose secret sits
 * in the URL fragment, which browsers never send to a server.
 */
export interface PermitCredential {
  v: 2;
  id: string;
  code: string;
  namespace: string;
  quantity: string;
  expiry: number;
  holderCommit: string;
  permitSecret: string;
  network: string;
}

const PERMIT_IMPORT_PATH = "/patient/medicines";
const FRAGMENT_KEY = "permit=";

export function permitCredential(
  permit: Permit,
  permitSecret: string,
  network: string,
): PermitCredential {
  const { id, code, namespace, quantity, expiry, holderCommit } = permit;
  return { v: 2, id, code, namespace, quantity, expiry, holderCommit, permitSecret, network };
}

/** The JSON a QR code carries. */
export const permitCode = (credential: PermitCredential) => JSON.stringify(credential);

export const permitLink = (credential: PermitCredential, origin: string) =>
  `${origin}${PERMIT_IMPORT_PATH}#${FRAGMENT_KEY}${textToBase64Url(permitCode(credential))}`;

/** The JSON inside a permit link or URL fragment. Any other text comes back unchanged. */
export function unwrapPermitLink(input: string): string {
  const text = input.trim();
  const marker = text.indexOf(FRAGMENT_KEY);
  return marker >= 0 ? base64UrlToText(text.slice(marker + FRAGMENT_KEY.length)) : text;
}

/** Reads a credential from a scanned or pasted code, a link, or a bare URL fragment. */
export function parsePermitCredential(input: string): PermitCredential | null {
  try {
    const credential = JSON.parse(unwrapPermitLink(input)) as Partial<PermitCredential>;
    return credential.v === 2 && credential.id && credential.permitSecret
      ? (credential as PermitCredential)
      : null;
  } catch {
    return null;
  }
}
