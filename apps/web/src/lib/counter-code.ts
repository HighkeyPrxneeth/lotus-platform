/** Codes a patient shows at the pharmacy. They carry no identity, and are never displayed. */

export interface PatientCode {
  permitId: string;
  permitSecret: string;
  commitment: string;
  network: string;
}

export interface PermitCredential {
  permitId: string;
  permitSecret: string;
}

export class CodeError extends Error {
  override name = "CodeError";
}

const SECRET = /^0x[0-9a-fA-F]{64}$/;
const COMMITMENT = /^[0-9]{1,78}$/;

function readJson(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Reads a one-time code. Its network must match, so a code from another deployment is refused. */
export function parsePatientCode(text: string, network: string): PatientCode {
  const value = readJson(text.trim());
  if (
    !value ||
    typeof value.permitId !== "string" ||
    typeof value.permitSecret !== "string" ||
    !SECRET.test(value.permitSecret) ||
    typeof value.commitment !== "string" ||
    !COMMITMENT.test(value.commitment)
  )
    throw new CodeError("This isn’t a LOTUS patient code. Ask the patient to reopen their code.");
  if (value.network !== network)
    throw new CodeError("This code was issued for a different LOTUS network.");
  return {
    permitId: value.permitId,
    permitSecret: value.permitSecret,
    commitment: value.commitment,
    network: value.network,
  };
}

/** A prescription credential or a one-time code: either proves the patient's consent to transfer. */
export function parsePermitCredential(text: string, network: string): PermitCredential {
  const value = readJson(text.trim());
  const permitId = value?.permitId ?? value?.id;
  if (
    !value ||
    typeof permitId !== "string" ||
    typeof value.permitSecret !== "string" ||
    !SECRET.test(value.permitSecret)
  )
    throw new CodeError("Use the prescription credential from the patient’s LOTUS app.");
  if (value.network !== undefined && value.network !== network)
    throw new CodeError("This credential was issued for a different LOTUS network.");
  return { permitId, permitSecret: value.permitSecret };
}

/** The ledger prefixes a failed batch with the item it stopped at: "Item 2: …". */
export function batchFailure(message: string): { item: number; reason: string } | null {
  const match = /^Item (\d+): (.+)$/s.exec(message);
  return match ? { item: Number(match[1]), reason: match[2]! } : null;
}
