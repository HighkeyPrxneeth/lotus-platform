// Sample data for the tests of the prescriber, regulator and operator screens: a staff user for any
// role, a lot, a recall, and a workspace for that role. Builds on fixtures.ts.
import type { Lot, Recall, Role, User, Workspace } from "@/lib/api/types";
import { workspaceFor } from "./fixtures";

export const staffUser = (role: Role, orgId: string | null = `org-${role}`): User => ({
  id: `member_${role}`,
  email: `${role}@lotus.test`,
  name: "Test Staff",
  role,
  orgId,
});

export const lotFixture = (extra: Partial<Lot> = {}): Lot => ({
  id: "0xlot1",
  name: "Metrolene 500 mg tablets",
  code: "0002-1433-80",
  namespace: "NDC",
  lotNumber: "TB23K118",
  expiry: 1_900_000_000,
  quantity: "1000",
  manufacturerId: "org-maker",
  manufacturer: "Meridian Laboratories",
  documentId: null,
  registeredAt: 1_700_000_000,
  dispensedUnits: "120",
  dispenseRecords: 8,
  reportCount: 0,
  severitySum: 0,
  safetySignal: false,
  currentSegment: 0,
  ...extra,
});

export const recallFixture = (extra: Partial<Recall> = {}): Recall => ({
  id: "recall-1",
  lotId: "0xlot1",
  classification: 1,
  reason: "Contamination found in retained samples.",
  instructions: "Stop taking this medicine.",
  fromSignal: false,
  documentId: null,
  regulatorId: "org-regulator",
  issuedAt: 1_800_000_000,
  cutoffRecords: 8,
  acks: 3,
  actions: { 1: 2, 2: 1, 3: 0 },
  ...extra,
});

export const careWorkspace = (role: Role, extra: Partial<Workspace> = {}): Workspace => ({
  ...workspaceFor(staffUser(role)),
  ...extra,
});
