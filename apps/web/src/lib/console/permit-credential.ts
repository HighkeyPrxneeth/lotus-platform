// The prescription credential a prescriber hands to a patient, as a QR code or a link.
import { base64UrlToText, textToBase64Url } from "@/lib/encoding";
import type { Permit } from "@/lib/api/types";

/**
 * The credential a patient imports into their vault. It holds the permit secret, so it only ever
 * travels from the prescriber's screen to the patient: as a QR code, or as a link whose secret sits
 * in the URL fragment, which browsers never send to a server.
 */
export interface PermitCredential {
  /** Format version, so a future format can be told apart. */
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

/** The patient app page that imports a credential from a link. */
const PERMIT_IMPORT_PATH = "/patient/medicines";
/** What comes right after "#" in a permit link; the encoded credential follows it. */
const FRAGMENT_KEY = "permit=";

/**
 * The credential for a permit, built from the permit record and the secret only the prescriber has.
 */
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

/** A link that opens the patient app and imports the credential, kept in the URL fragment. */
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
    if (credential.v !== 2 || !credential.id || !credential.permitSecret) return null;
    return credential as PermitCredential;
  } catch {
    // Not JSON, not decodable, or not an object at all.
    return null;
  }
}
