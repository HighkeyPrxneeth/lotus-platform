import { recoverSecret, splitSecret } from "@lotus/zk";
import type { AttackResult } from "../result.ts";
import { seededSecret } from "../stats.ts";

async function recovers(shares: readonly string[], secret: bigint): Promise<boolean> {
  try {
    return (await recoverSecret(shares)) === secret;
  } catch {
    return false;
  }
}

/**
 * A4 · Pharmacy and prescriber pool their guardian shares.
 *
 * The patient secret is split 2-of-3. With the default guardians (device, pharmacy of record,
 * prescriber) the two professionals, who already know the patient, hold two shares between
 * them. If the patient names a family member instead of one professional, the professionals hold
 * a single share, which reveals nothing.
 */
export async function guardianCollusion(): Promise<AttackResult> {
  const secret = seededSecret("A4:patient");
  const [, pharmacy, prescriber] = await splitSecret(secret);
  const defaultGuardiansRecover = await recovers([pharmacy!, prescriber!], secret);

  const [, , professional] = await splitSecret(secret);
  const oneProfessionalShareRecovers = await recovers([professional!], secret);

  return {
    id: "A4",
    name: "Pharmacy and prescriber pool guardian shares",
    scenario:
      "The pharmacy of record and the prescriber combine the guardian shares they hold to reconstruct the patient secret and with it the full dispense history.",
    outcome:
      defaultGuardiansRecover && !oneProfessionalShareRecovers ? "trust-boundary" : "investigate",
    finding: `With the default guardians the two professionals ${defaultGuardiansRecover ? "can" : "cannot"} reconstruct the secret; when the patient names a family guardian they hold one share between them, which ${oneProfessionalShareRecovers ? "still recovers it" : "recovers nothing"}.`,
    metrics: {
      threshold: "2-of-3",
      defaultGuardiansRecover,
      oneProfessionalShareRecovers,
    },
  };
}
