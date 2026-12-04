/**
 * Where the integration tests find the running Fabric network, FireFly and IPFS, and checks
 * that skip a test with a clear reason when one of them is not running.
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  DEFAULT_FABRIC_CONFIG,
  DEFAULT_FIREFLY_CONFIG,
  DEFAULT_IPFS_API,
  repoRoot,
} from "../../src/config.ts";
import { FabricConnection } from "../../src/ledger/fabric-connection.ts";
import { IpfsStore } from "../../src/storage/ipfs.ts";

export const fabricConfigPath = resolve(
  repoRoot,
  process.env.LOTUS_FABRIC_CONFIG ?? DEFAULT_FABRIC_CONFIG,
);
const fireflyPath = resolve(repoRoot, process.env.LOTUS_FIREFLY_CONFIG ?? DEFAULT_FIREFLY_CONFIG);
export const fireflyConfigPath = existsSync(fireflyPath) ? fireflyPath : null;
export const ipfsApi = process.env.LOTUS_IPFS_API ?? DEFAULT_IPFS_API;

/** A skip reason when the Fabric network is not running, or false when it is. */
export async function fabricUnavailable(): Promise<string | false> {
  if (!existsSync(fabricConfigPath))
    return `no Fabric connection file at ${fabricConfigPath} (run npm run network:up)`;
  const connection = new FabricConnection(fabricConfigPath);
  try {
    const peers = await connection.peerStatus();
    return peers.some((peer) => peer.status === "up") ? false : "no Fabric peer is reachable";
  } catch (error) {
    return `Fabric connection file is unusable: ${(error as Error).message}`;
  } finally {
    connection.close();
  }
}

/** The same for FireFly, which also needs the Fabric network. */
export async function fireflyUnavailable(): Promise<string | false> {
  const fabric = await fabricUnavailable();
  if (fabric) return fabric;
  return fireflyConfigPath ? false : "no FireFly connection file in network/.state";
}

/** The same for IPFS. */
export async function ipfsUnavailable(): Promise<string | false> {
  try {
    await new IpfsStore(ipfsApi).health(2_000);
    return false;
  } catch {
    return `IPFS RPC is not reachable at ${ipfsApi}`;
  }
}
