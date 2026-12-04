/**
 * Connections to the Fabric network described in network/.state/gateway.json: a Fabric
 * Gateway connection per enrolled identity (the Gateway is the peer service a client sends
 * transactions through), the channel's block height, and quick reachability probes.
 */
import { createPrivateKey } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import type { Client } from "@grpc/grpc-js";
import type { Contract, Gateway, Network } from "@hyperledger/fabric-gateway";
import { Certificate } from "@fidm/x509";
import type { Actor } from "../types.ts";
import { HttpError } from "../http/errors.ts";
import type { PeerStatus } from "./types.ts";

/**
 * One enrolled Fabric identity: the MSP (membership service provider, the organization that
 * issued it), the peer it talks to, and files holding its certificate, its private key and
 * the peer's TLS certificate.
 */
interface FabricIdentity {
  mspId: string;
  endpoint: string;
  peerHost: string;
  certificate: string;
  privateKey: string;
  tlsCertificate: string;
}

interface FabricPeer {
  name: string;
  mspId: string;
  endpoint: string;
  peerHost: string;
  tlsCertificate: string;
}

/** Contents of network/.state/gateway.json. */
export interface GatewayConfig {
  network: string;
  channel: string;
  chaincode: string;
  /** The identity public reads run as: the operator enrolled when the network was set up. */
  publicReader: Actor;
  /** Enrolled identities by actor id. */
  identities: Record<string, FabricIdentity>;
  /** Spare certificates enrolled ahead of time, handed to staff as they join. */
  identityPool?: FabricIdentity[];
  peers?: FabricPeer[];
}

/**
 * Fabric's client identity id for a certificate file: `x509::<subject>::<issuer>`, each part
 * listing the certificate's name fields as "/CN=...". The chaincode identifies callers by
 * this id (fabric-shim's ClientIdentity.getID()), so it must be built exactly the same way,
 * quirk included: `.replace("/", "\\/")` escapes only the first slash in each value, because
 * that is what fabric-shim does.
 */
export function fabricIdentityString(certificatePath: string): string {
  const certificate = Certificate.fromPEM(readFileSync(certificatePath));
  const formatName = (name: { attributes: { shortName: string; value: string }[] }) =>
    name.attributes
      .map((attribute) => "/" + attribute.shortName + "=" + attribute.value.replace("/", "\\/"))
      .join("");
  return `x509::${formatName(certificate.subject)}::${formatName(certificate.issuer)}`;
}

/** Largest gRPC reply accepted, 128 MB. */
const MAX_REPLY_BYTES = 128 * 1024 * 1024;

/**
 * Gateway connections to the peers named in gateway.json, one per enrolled identity, plus
 * peer probes. The gRPC, Fabric Gateway and Fabric protobuf libraries are imported on first
 * use, so the local ledger never loads them; only the certificate parser loads up front.
 */
export class FabricConnection {
  readonly config: GatewayConfig;
  private readonly configPath: string;
  /** Open connections, by certificate file. */
  private readonly gateways = new Map<
    string,
    { client: Client; gateway: Gateway; network: Network }
  >();
  /** Bare gRPC clients used only to check a peer is reachable, by endpoint. */
  private readonly probes = new Map<string, Client>();

  constructor(configPath: string) {
    this.configPath = configPath;
    this.config = JSON.parse(readFileSync(configPath, "utf8"));
  }

  identityFor(actor: Actor): FabricIdentity {
    const identity = this.config.identities[actor.id];
    if (!identity)
      throw new HttpError(
        503,
        "FABRIC_IDENTITY_REQUIRED",
        "This actor has no enrolled Fabric identity. Ask the operator to enroll it.",
      );
    return identity;
  }

  private async grpcClient(
    identity: Pick<FabricPeer, "endpoint" | "peerHost" | "tlsCertificate">,
  ): Promise<Client> {
    const grpc = await import("@grpc/grpc-js");
    return new grpc.Client(
      identity.endpoint,
      grpc.credentials.createSsl(readFileSync(identity.tlsCertificate)),
      {
        // The peer's TLS certificate names its own host (such as peer0.org1.example.com),
        // which can differ from the address dialed (such as localhost).
        "grpc.ssl_target_name_override": identity.peerHost,
        // The public feed grows with every fill, and gRPC refuses replies over 4 MB by default.
        "grpc.max_receive_message_length": MAX_REPLY_BYTES,
      },
    );
  }

  /** The channel as seen by the actor's identity, connecting on first use. */
  async network(actor: Actor): Promise<Network> {
    const identity = this.identityFor(actor);
    const cached = this.gateways.get(identity.certificate);
    if (cached) return cached.network;
    const { connect, signers, hash } = await import("@hyperledger/fabric-gateway");
    const client = await this.grpcClient(identity);
    const gateway = connect({
      client,
      identity: { mspId: identity.mspId, credentials: readFileSync(identity.certificate) },
      signer: signers.newPrivateKeySigner(createPrivateKey(readFileSync(identity.privateKey))),
      hash: hash.sha256,
      // Time limits per step: a read, endorsement (peers run the transaction and sign the
      // result), handing it to the orderer, and waiting for the block that commits it.
      evaluateOptions: () => ({ deadline: Date.now() + 15_000 }),
      endorseOptions: () => ({ deadline: Date.now() + 30_000 }),
      submitOptions: () => ({ deadline: Date.now() + 15_000 }),
      commitStatusOptions: () => ({ deadline: Date.now() + 60_000 }),
    });
    const network = gateway.getNetwork(this.config.channel);
    this.gateways.set(identity.certificate, { client, gateway, network });
    return network;
  }

  /** The `Lotus` contract inside the chaincode, as seen by the actor's identity. */
  async contract(actor: Actor): Promise<Contract> {
    return (await this.network(actor)).getContract(this.config.chaincode, "Lotus");
  }

  /**
   * Channel height (number of blocks), from qscc, the query system chaincode built into
   * every peer that answers questions about the chain itself.
   */
  async height(): Promise<number> {
    const network = await this.network(this.config.publicReader);
    const bytes = await network
      .getContract("qscc")
      .evaluateTransaction("GetChainInfo", this.config.channel);
    const protos = (await import("@hyperledger/fabric-protos")).default;
    return Number(protos.common.BlockchainInfo.deserializeBinary(bytes).getHeight());
  }

  /** The channel's peers: the `peers` list when gateway.json has one, else every identity's peer. */
  peers(): FabricPeer[] {
    if (this.config.peers?.length) return this.config.peers;
    const byEndpoint = new Map<string, FabricPeer>();
    for (const identity of [
      ...Object.values(this.config.identities),
      ...(this.config.identityPool ?? []),
    ])
      if (!byEndpoint.has(identity.endpoint))
        byEndpoint.set(identity.endpoint, { ...identity, name: identity.peerHost });
    return [...byEndpoint.values()];
  }

  /** Whether each peer accepts a connection within `timeoutMs`. */
  async peerStatus(timeoutMs = 2_000): Promise<PeerStatus[]> {
    return Promise.all(
      this.peers().map(async (peer) => {
        let client = this.probes.get(peer.endpoint);
        if (!client) {
          client = await this.grpcClient(peer);
          this.probes.set(peer.endpoint, client);
        }
        const probe = client;
        const up = await new Promise<boolean>((resolve) =>
          probe.waitForReady(Date.now() + timeoutMs, (error) => resolve(!error)),
        );
        return { name: peer.name, org: peer.mspId, status: up ? "up" : "down" } as const;
      }),
    );
  }

  /** Persists a newly assigned identity so it survives restarts. */
  saveIdentity(actorId: string, identity: FabricIdentity) {
    this.config.identities[actorId] = identity;
    writeFileSync(this.configPath, JSON.stringify(this.config, null, 2));
  }

  close() {
    for (const { gateway, client } of this.gateways.values()) {
      gateway.close();
      client.close();
    }
    for (const client of this.probes.values()) client.close();
    this.gateways.clear();
    this.probes.clear();
  }
}
