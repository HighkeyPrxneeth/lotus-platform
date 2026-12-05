// The rows of the status board in the Integrations section (operators and auditors): one per
// service the API runs on (the ledger, its peers, the FireFly gateway, document storage) and one
// for recorded test evidence.
import type { IntegrationsResponse } from "@/lib/api/types";
import type { LedgerView } from "@/lib/ledger";

export type ServiceHealth = "up" | "down" | "off";

export interface ServiceRow {
  id: string;
  name: string;
  health: ServiceHealth;
  /** One plain sentence on the current state. */
  detail: string;
  /** Replaces "Not in use" when the service is on but has nothing to show yet. */
  offLabel?: string;
  facts: { label: string; value: string }[];
}

type Fact = ServiceRow["facts"][number];
type DocumentStorage = IntegrationsResponse["documentStorage"];

const ledgerName = (mode: string) => (mode === "fabric" ? "Hyperledger Fabric" : "Local ledger");

/** Network, channel, chaincode and block height, leaving out whatever the API did not report. */
function ledgerFacts(status: LedgerView): Fact[] {
  const facts: Fact[] = [{ label: "Network", value: status.network }];
  if (status.channel) facts.push({ label: "Channel", value: status.channel });
  if (status.chaincode) facts.push({ label: "Chaincode", value: status.chaincode });
  if (status.height !== null)
    facts.push({ label: "Height", value: status.height.toLocaleString() });
  return facts;
}

/** The ledger itself: down when any Fabric peer is down. */
function ledgerRow(status: LedgerView, peersDown: number): ServiceRow {
  return {
    id: "ledger",
    name: ledgerName(status.mode),
    health: peersDown ? "down" : "up",
    detail:
      status.mode === "fabric"
        ? "Commands are endorsed and ordered on the Fabric channel."
        : "Commands run against the domain engine on this server's database.",
    facts: ledgerFacts(status),
  };
}

/**
 * Fabric peers (the servers that each keep a copy of the ledger): down if none reported or any is
 * down.
 */
function peersRow(status: LedgerView, peersDown: number): ServiceRow {
  return {
    id: "peers",
    name: "Peers",
    health: !status.peers.length || peersDown ? "down" : "up",
    detail: status.peers.length
      ? `${status.peers.length - peersDown} of ${status.peers.length} peers responding.`
      : "No peers reported.",
    facts: status.peers.map((peer) => ({
      label: `${peer.name} (${peer.org})`,
      value: peer.status === "up" ? "Up" : "Down",
    })),
  };
}

/** FireFly, an optional gateway in front of Fabric. "off" when this profile does not use it. */
function fireflyRow(
  status: LedgerView,
  integrations: IntegrationsResponse | undefined,
): ServiceRow {
  if (!status.firefly)
    return {
      id: "firefly",
      name: "FireFly gateway",
      health: "off",
      detail: "Not used by this profile.",
      facts: [],
    };
  return {
    id: "firefly",
    name: "FireFly gateway",
    health: status.firefly.status === "up" ? "up" : "down",
    detail:
      status.firefly.status === "up"
        ? "Submitting transactions and streaming commit events."
        : (integrations?.firefly.error ?? "The gateway isn’t responding."),
    facts: [{ label: "Namespaces", value: status.firefly.namespaces.join(", ") || "None" }],
  };
}

/** One sentence on where documents are kept, or why the store cannot be reached. */
function storageDetail(storage: DocumentStorage): string {
  if (!storage.connected) return storage.error ?? "The store isn’t responding.";
  // IPFS is a shared file network; "pinned" means this server keeps its copy stored there.
  if (storage.type === "ipfs") return "Documents are sealed, then pinned as ciphertext.";
  return "Documents are sealed in this server's encrypted database.";
}

/** Document storage: IPFS when configured, otherwise the server's own encrypted database. */
function storageRow(
  integrations: IntegrationsResponse,
  status: LedgerView | undefined,
): ServiceRow {
  const storage = integrations.documentStorage;
  const facts: Fact[] = [];
  if (storage.version) facts.push({ label: "Version", value: storage.version });
  if (status?.ipfs?.peerId) facts.push({ label: "Peer id", value: status.ipfs.peerId });
  return {
    id: "storage",
    name: storage.type === "ipfs" ? "IPFS document storage" : "Encrypted document storage",
    health: storage.connected ? "up" : "down",
    detail: storageDetail(storage),
    facts,
  };
}

/** Whether a benchmark run (Caliper) and a gateway acceptance test have been recorded. */
function evidenceRow(integrations: IntegrationsResponse): ServiceRow {
  return {
    id: "evidence",
    name: "Measured evidence",
    health: integrations.caliper || integrations.verification ? "up" : "off",
    offLabel: "Not recorded",
    detail: `Benchmark ${integrations.caliper ? "recorded" : "not recorded"}. Gateway acceptance ${integrations.verification ? "recorded" : "not recorded"}.`,
    facts: [],
  };
}

/** Everything here comes from what the API reported; a part it didn't report is "off", never "up". */
export function serviceRows(
  status: LedgerView | undefined,
  integrations: IntegrationsResponse | undefined,
): ServiceRow[] {
  const rows: ServiceRow[] = [];
  if (status) {
    const peersDown = status.peers.filter((peer) => peer.status === "down").length;
    rows.push(ledgerRow(status, peersDown));
    if (status.mode === "fabric") rows.push(peersRow(status, peersDown));
    rows.push(fireflyRow(status, integrations));
  }
  if (integrations) {
    rows.push(storageRow(integrations, status));
    rows.push(evidenceRow(integrations));
  }
  return rows;
}

/** The summary line above the board: how many services are down, or that all are fine. */
export function overallHealth(rows: readonly ServiceRow[]) {
  const down = rows.filter((row) => row.health === "down").length;
  if (down)
    return {
      ok: false,
      label: `${down} ${down === 1 ? "service needs" : "services need"} attention`,
    };
  return { ok: true, label: "All connected services are operating" };
}
