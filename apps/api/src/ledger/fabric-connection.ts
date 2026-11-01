import { createPrivateKey } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import type { Client } from "@grpc/grpc-js";
import type { Contract, Gateway, Network } from "@hyperledger/fabric-gateway";
import { Certificate } from "@fidm/x509";
import type { Actor } from "../domain/types.ts";
import { HttpError } from "../http/errors.ts";
import type { PeerStatus } from "./types.ts";

export interface FabricIdentity {
  mspId: string;
  endpoint: string;
  peerHost: string;
  certificate: string;
  privateKey: string;
  tlsCertificate: string;
}

export interface FabricPeer {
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
  publicReader: Actor;
  identities: Record<string, FabricIdentity>;
  identityPool?: FabricIdentity[];
  peers?: FabricPeer[];
}

/** Fabric's client identity id (`x509::/subject::/issuer`) for a certificate file. */
export function fabricIdentityString(certificatePath: string): string {
  const cert = Certificate.fromPEM(readFileSync(certificatePath));
  const format = (dn: { attributes: { shortName: string; value: string }[] }) =>
    dn.attributes.map((a) => "/" + a.shortName + "=" + a.value.replace("/", "\\/")).join("");
  return `x509::${format(cert.subject)}::${format(cert.issuer)}`;
}

/**
 * Gateway connections to the peers named in gateway.json, one per enrolled identity.
 * The Fabric client libraries load on first use so local mode never needs them.
 */
const MAX_REPLY_BYTES = 128 * 1024 * 1024;

export class FabricConnection {
  readonly config: GatewayConfig;
  private readonly configPath: string;
  private readonly gateways = new Map<
    string,
    { client: Client; gateway: Gateway; network: Network }
  >();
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
        "grpc.ssl_target_name_override": identity.peerHost,
        // The public feed grows with every fill, and gRPC refuses replies over 4 MB by default.
        "grpc.max_receive_message_length": MAX_REPLY_BYTES,
      },
    );
  }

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
      evaluateOptions: () => ({ deadline: Date.now() + 15_000 }),
      endorseOptions: () => ({ deadline: Date.now() + 30_000 }),
      submitOptions: () => ({ deadline: Date.now() + 15_000 }),
      commitStatusOptions: () => ({ deadline: Date.now() + 60_000 }),
    });
    const network = gateway.getNetwork(this.config.channel);
    this.gateways.set(identity.certificate, { client, gateway, network });
    return network;
  }

  async contract(actor: Actor): Promise<Contract> {
    return (await this.network(actor)).getContract(this.config.chaincode, "Lotus");
  }

  /** Channel height from the peer's query system chaincode. */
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

  async peerStatus(timeoutMs = 2_000): Promise<PeerStatus[]> {
    return Promise.all(
      this.peers().map(async (peer) => {
        let client = this.probes.get(peer.endpoint);
        if (!client) {
          client = await this.grpcClient(peer);
          this.probes.set(peer.endpoint, client);
        }
        const probe = client;
        const up = await new Promise<boolean>((done) =>
          probe.waitForReady(Date.now() + timeoutMs, (error) => done(!error)),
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
