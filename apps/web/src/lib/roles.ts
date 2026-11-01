import type { Role } from "@/lib/api/types";

export const roleNames: Record<Role, string> = {
  manufacturer: "Manufacturer",
  distributor: "Distributor",
  pharmacy: "Pharmacy",
  prescriber: "Prescriber",
  regulator: "Safety authority",
  operator: "Operator",
  auditor: "Auditor",
};

export const roleName = (role: string) => roleNames[role as Role] ?? role;

export const recallClassNames = { 1: "Class I", 2: "Class II", 3: "Class III" } as const;

/** What a Class I/II/III recall means, in plain language. */
export const recallClassDescriptions = {
  1: "Serious risk to health. Act now.",
  2: "May cause temporary or reversible health problems.",
  3: "Unlikely to cause harm, but the product breaks a rule.",
} as const;

/** Acknowledgement actions a patient can report anonymously after a recall. */
export const recallActionNames = {
  1: "Stopped using it",
  2: "Returned it to the pharmacy",
  3: "Consulted a doctor",
} as const;
