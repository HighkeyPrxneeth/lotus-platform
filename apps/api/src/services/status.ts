// Builds the public ledger status: ledger health plus IPFS health, safe to show anyone.
import type { Ledger, LedgerStatus } from "../ledger/types.ts";
import type { IpfsStore } from "../storage/ipfs.ts";

/** How long one IPFS check is reused. */
const IPFS_TTL_MS = 5_000;

/**
 * Returns a reader for the public ledger status. Every field is copied by name, so
 * nothing from configuration files or ledger records can reach the response. The
 * IPFS probe is cached briefly because the stream re-reads status after each commit.
 */
export function createStatusReader(
  ledger: Ledger,
  ipfs: IpfsStore | null,
): () => Promise<LedgerStatus> {
  let ipfsCache: { at: number; value: Promise<LedgerStatus["ipfs"]> } | null = null;
  /**
   * IPFS is "up" when it answers; its peer id (its identity on the IPFS network) is shown when
   * known.
   */
  const probeIpfs = async (store: IpfsStore): Promise<LedgerStatus["ipfs"]> => {
    try {
      const peerId = await store.peerId();
      return peerId ? { status: "up", peerId } : { status: "up" };
    } catch {
      return { status: "down" };
    }
  };

  return async () => {
    const base = await ledger.status();
    if (ipfs && (!ipfsCache || Date.now() - ipfsCache.at > IPFS_TTL_MS))
      ipfsCache = { at: Date.now(), value: probeIpfs(ipfs) };
    const ipfsStatus = ipfs && ipfsCache ? await ipfsCache.value : undefined;
    return {
      mode: base.mode,
      network: base.network,
      ...(base.channel ? { channel: base.channel } : {}),
      ...(base.chaincode ? { chaincode: base.chaincode } : {}),
      height: base.height,
      peers: base.peers.map((peer) => ({ name: peer.name, org: peer.org, status: peer.status })),
      ...(base.firefly
        ? { firefly: { status: base.firefly.status, namespaces: [...base.firefly.namespaces] } }
        : {}),
      ...(ipfsStatus ? { ipfs: ipfsStatus } : {}),
      checkedAt: Date.now(),
    };
  };
}
