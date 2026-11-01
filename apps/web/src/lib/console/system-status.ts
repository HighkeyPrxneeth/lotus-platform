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

const ledgerName = (mode: string) => (mode === "fabric" ? "Hyperledger Fabric" : "Local ledger");

/** Everything here comes from what the API reported; a part it didn't report is "off", never "up". */
export function serviceRows(
  status: LedgerView | undefined,
  integrations: IntegrationsResponse | undefined,
): ServiceRow[] {
  const rows: ServiceRow[] = [];
  if (status) {
    const peersDown = status.peers.filter((peer) => peer.status === "down").length;
    rows.push({
      id: "ledger",
      name: ledgerName(status.mode),
      health: peersDown ? "down" : "up",
      detail:
        status.mode === "fabric"
          ? "Commands are endorsed and ordered on the Fabric channel."
          : "Commands run against the domain engine on this server's database.",
      facts: [
        { label: "Network", value: status.network },
        ...(status.channel ? [{ label: "Channel", value: status.channel }] : []),
        ...(status.chaincode ? [{ label: "Chaincode", value: status.chaincode }] : []),
        ...(status.height !== null
          ? [{ label: "Height", value: status.height.toLocaleString() }]
          : []),
      ],
    });
    if (status.mode === "fabric")
      rows.push({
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
      });
    rows.push(
      status.firefly
        ? {
            id: "firefly",
            name: "FireFly gateway",
            health: status.firefly.status === "up" ? "up" : "down",
            detail:
              status.firefly.status === "up"
                ? "Submitting transactions and streaming commit events."
                : (integrations?.firefly.error ?? "The gateway isn’t responding."),
            facts: [{ label: "Namespaces", value: status.firefly.namespaces.join(", ") || "None" }],
          }
        : {
            id: "firefly",
            name: "FireFly gateway",
            health: "off",
            detail: "Not used by this profile.",
            facts: [],
          },
    );
  }
  if (integrations) {
    const storage = integrations.documentStorage;
    rows.push({
      id: "storage",
      name: storage.type === "ipfs" ? "IPFS document storage" : "Encrypted document storage",
      health: storage.connected ? "up" : "down",
      detail: storage.connected
        ? storage.type === "ipfs"
          ? "Documents are sealed, then pinned as ciphertext."
          : "Documents are sealed in this server's encrypted database."
        : (storage.error ?? "The store isn’t responding."),
      facts: [
        ...(storage.version ? [{ label: "Version", value: storage.version }] : []),
        ...(status?.ipfs?.peerId ? [{ label: "Peer id", value: status.ipfs.peerId }] : []),
      ],
    });
    rows.push({
      id: "evidence",
      name: "Measured evidence",
      health: integrations.caliper || integrations.verification ? "up" : "off",
      offLabel: "Not recorded",
      detail: `Benchmark ${integrations.caliper ? "recorded" : "not recorded"}. Gateway acceptance ${integrations.verification ? "recorded" : "not recorded"}.`,
      facts: [],
    });
  }
  return rows;
}

export function overallHealth(rows: readonly ServiceRow[]) {
  const down = rows.filter((row) => row.health === "down").length;
  if (down)
    return {
      ok: false,
      label: `${down} ${down === 1 ? "service needs" : "services need"} attention`,
    };
  return { ok: true, label: "All connected services are operating" };
}
