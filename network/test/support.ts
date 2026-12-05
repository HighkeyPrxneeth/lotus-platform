// Shared helpers for the Fabric smoke test and the benchmark: reading the connection files,
// deciding whether the network is up, opening Fabric Gateway connections and calling FireFly.
// The Fabric Gateway is the peer service a client submits transactions through over gRPC.
import { createHash, createPrivateKey } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { connect as connectTcp } from "node:net";
import { join } from "node:path";
import * as grpc from "@grpc/grpc-js";
import { connect, hash, signers, type Gateway } from "@hyperledger/fabric-gateway";
import { canonical } from "@lotus/domain/crypto";
import { identityId, type GatewayConfig, type GatewayIdentity } from "../lib/identities.ts";
import { FIREFLY_PORT, IPFS_API, ORGS, SMOKE_CHANNEL, STATE_DIR } from "../lib/settings.ts";

const gatewayFile = join(STATE_DIR, "gateway.json");
const fireflyFile = join(STATE_DIR, "firefly.json");

/** Contents of network/.state/firefly.json. */
export interface FireFlyConfig {
  baseUrl: string;
  channel: string;
  chaincode: string;
  namespaceByMsp: Record<string, string>;
  listener: { name: string };
  smoke: { channel: string; listener: string };
}

/** A LOTUS actor as the chaincode records it. */
export interface ActorRef {
  id: string;
  orgId: string | null;
  role: string;
}

/** Whether something accepts TCP connections on a local port, within two seconds. */
const portIsOpen = (port: number) =>
  new Promise<boolean>((resolve) => {
    const socket = connectTcp({ host: "127.0.0.1", port, timeout: 2000 });
    socket.once("connect", () => {
      socket.end();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
    socket.once("timeout", () => {
      socket.destroy();
      resolve(false);
    });
  });

/** Why the suite cannot run, or false when the whole network answers. */
export async function skipReason(): Promise<string | false> {
  if (!existsSync(gatewayFile) || !existsSync(fireflyFile))
    return "network/.state has no connection files; run `npm run network:up` first";
  if (!existsSync(join(STATE_DIR, "channel", `${SMOKE_CHANNEL}.block`)))
    return `the ${SMOKE_CHANNEL} channel is missing; rerun \`npm run network:up\``;
  const ports = [...ORGS.map((org) => org.port), FIREFLY_PORT, Number(new URL(IPFS_API).port)];
  const closed = [];
  for (const port of ports) if (!(await portIsOpen(port))) closed.push(port);
  return closed.length
    ? `network is down (ports ${closed.join(", ")} closed); run \`npm run network:up\``
    : false;
}

export const readConfigs = () => ({
  gateway: JSON.parse(readFileSync(gatewayFile, "utf8")) as GatewayConfig,
  firefly: JSON.parse(readFileSync(fireflyFile, "utf8")) as FireFlyConfig,
});

/**
 * Fabric Gateway connections, opened the same way apps/api FabricLedger opens them, and kept so
 * `close` can shut them all at the end.
 */
export class Gateways {
  readonly #open: { gateway: Gateway; client: grpc.Client }[] = [];

  /** A handle on the chaincode's `Lotus` contract on `channel`, signing as `identity`. */
  contract(identity: GatewayIdentity, channel: string, chaincode: string) {
    const client = new grpc.Client(
      identity.endpoint,
      grpc.credentials.createSsl(readFileSync(identity.tlsCertificate)),
      {
        // The peer's TLS certificate names its Docker host name, not localhost.
        "grpc.ssl_target_name_override": identity.peerHost,
        "grpc.max_receive_message_length": 128 * 1024 * 1024,
      },
    );
    const gateway = connect({
      client,
      identity: { mspId: identity.mspId, credentials: readFileSync(identity.certificate) },
      signer: signers.newPrivateKeySigner(createPrivateKey(readFileSync(identity.privateKey))),
      hash: hash.sha256,
    });
    this.#open.push({ gateway, client });
    return gateway.getNetwork(channel).getContract(chaincode, "Lotus");
  }

  close() {
    for (const { gateway, client } of this.#open.splice(0)) {
      gateway.close();
      client.close();
    }
  }
}

/**
 * Assertion predicate for a rejected submit: the chaincode's `CODE(status): message` arrives in the
 * endorsement error details, which is where apps/api FabricLedger reads it from too.
 */
export const domainError = (code: string) => (error: unknown) => {
  const details = (error as { details?: { message: string }[] }).details ?? [];
  const text = [(error as Error).message, ...details.map((detail) => detail.message)].join(" ");
  if (!text.includes(`${code}(`)) throw new Error(`Expected ${code}, got: ${text}`);
  return true;
};

/** Parses a transaction's result: the chaincode returns JSON as bytes. */
export const decode = <T = any>(bytes: Uint8Array): T => JSON.parse(Buffer.from(bytes).toString());

/** The digest CommandResult checks, computed as apps/api does. */
export const commandDigest = (actor: ActorRef, command: string, payload: unknown) =>
  createHash("sha256")
    .update(
      canonical({
        actor: { id: actor.id, orgId: actor.orgId, role: actor.role },
        command,
        payload,
      }),
    )
    .digest("hex");

/** FireFly signing key: `<MSP>::x509::<subject>::<issuer>`, as apps/api FireFlyClient builds it. */
export const fireflyKey = (identity: GatewayIdentity) =>
  `${identity.mspId}::${identityId(identity.certificate)}`;

/** Calls FireFly's REST API in one namespace: POST when there is a body, GET otherwise. */
export async function fireflyRequest<T = any>(
  config: FireFlyConfig,
  namespace: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const response = await fetch(`${config.baseUrl}/api/v1/namespaces/${namespace}${path}`, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(70_000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(`FireFly HTTP ${response.status}: ${JSON.stringify(result)}`);
  return result as T;
}

/** Inline method definition for /contracts/invoke and /contracts/query (string parameters). */
export const fireflyMethod = (name: string, params: string[]) => ({
  name: `Lotus:${name}`,
  params: params.map((param) => ({ name: param, schema: { type: "string" } })),
  returns: [],
});
