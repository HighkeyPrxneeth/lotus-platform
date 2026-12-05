/**
 * Reading the codes a patient shows at the pharmacy counter. They carry no identity, and the
 * console never displays their secrets.
 */

/** A one-time code from the patient app, shown when collecting medicine. */
export interface PatientCode {
  permitId: string;
  permitSecret: string;
  /**
   * A commitment: a one-time number the dispense records in place of the patient's identity.
   * Only the patient's app can later show that it made it.
   */
  commitment: string;
}

/** What a pharmacy needs to move a prescription to another pharmacy. */
export interface PermitCredential {
  permitId: string;
  permitSecret: string;
}

/** Thrown with a message to show the pharmacist when a code cannot be used. */
export class CodeError extends Error {
  override name = "CodeError";
}

/** "0x" and 64 hex digits: a 256-bit secret. */
const SECRET = /^0x[0-9a-fA-F]{64}$/;
/** A decimal number of at most 78 digits, enough for any 256-bit value. */
const COMMITMENT = /^[0-9]{1,78}$/;

/** The JSON object in the text, or null when it is not a JSON object. */
function readJson(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Reads a one-time code. A code naming another deployment's network is refused. */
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
  if (value.network !== undefined && value.network !== network)
    throw new CodeError("This code was issued for a different LOTUS network.");
  return {
    permitId: value.permitId,
    permitSecret: value.permitSecret,
    commitment: value.commitment,
  };
}

/** A prescription credential or a one-time code: either proves the patient's consent to transfer. */
export function parsePermitCredential(text: string, network: string): PermitCredential {
  const value = readJson(text.trim());
  // A one-time code names the permit "permitId"; a prescription credential names it "id".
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
  // The "s" flag lets the reason run over several lines.
  const match = /^Item (\d+): (.+)$/s.exec(message);
  return match ? { item: Number(match[1]), reason: match[2]! } : null;
}
