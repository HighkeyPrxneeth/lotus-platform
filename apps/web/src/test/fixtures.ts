import type { Session, User, Workspace } from "@/lib/api/types";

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
  user,
  ledger: "local",
  transport: "sqlite",
  network: "lotus-local-v2",
  checkedAt: Date.now(),
  sandbox: false,
});
