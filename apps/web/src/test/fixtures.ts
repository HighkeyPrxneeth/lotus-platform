// Ready-made sample data for unit tests: a session, a signed-in pharmacist, an empty workspace,
// and one lot, stock row and shipment. Each builder takes overrides, so a test changes only the
// fields it cares about.
import type { Lot, Session, Shipment, Stock, User, Workspace } from "@/lib/api/types";

export const session = (user: User | null, extra: Partial<Session> = {}): Session => ({
  user,
  csrf: user ? "csrf-token" : null,
  setupRequired: false,
  ledger: "local",
  transport: "sqlite",
  network: "lotus-local-v2",
  sandbox: false,
  ...extra,
});

export const pharmacist: User = {
  id: "member_1",
  email: "pharmacist@northside.test",
  name: "Asha Rao",
  role: "pharmacy",
  orgId: "org-pharmacy",
};

export const workspaceFor = (user: User): Workspace => ({
  organizations: [
    {
      id: "org-pharmacy",
      name: "Northside Pharmacy",
      type: "pharmacy",
      region: 1,
      facility: "Main counter",
      active: true,
    },
  ],
  lots: [],
  stocks: [],
  shipments: [],
  permits: [],
  receipts: [],
  recalls: [],
  reports: [],
  regions: [],
  actors: [],
  adjustments: [],
  documents: [],
  user,
  ledger: "local",
  transport: "sqlite",
  network: "lotus-local-v2",
  checkedAt: Date.now(),
  sandbox: false,
});

export const lotFixture = (overrides: Partial<Lot> = {}): Lot => ({
  id: "0xlot1",
  name: "Amoxicillin 500 mg",
  code: "0093-3109",
  namespace: "NDC",
  lotNumber: "AMX-2411",
  expiry: Math.floor(Date.now() / 1000) + 400 * 86_400,
  quantity: "1200",
  manufacturerId: "org-manufacturer",
  manufacturer: "Meridian Pharma",
  documentId: null,
  registeredAt: 1_760_000_000,
  dispensedUnits: "0",
  dispenseRecords: 0,
  reportCount: 0,
  severitySum: 0,
  safetySignal: false,
  currentSegment: 0,
  ...overrides,
});

export const stockFixture = (overrides: Partial<Stock> = {}): Stock => ({
  lotId: "0xlot1",
  orgId: "org-pharmacy",
  available: "250",
  quarantine: "0",
  inTransit: "0",
  inbound: "250",
  dispensed: "0",
  returned: "0",
  shrinkage: "0",
  ...overrides,
});

export const shipmentFixture = (overrides: Partial<Shipment> = {}): Shipment => ({
  id: "shipment-1",
  lotId: "0xlot1",
  fromOrgId: "org-distributor",
  toOrgId: "org-pharmacy",
  quantity: "250",
  status: "pending",
  kind: "shipment",
  sourceBucket: "available",
  documentId: null,
  createdAt: 1_760_000_000,
  reason: "",
  ...overrides,
});
