import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { HttpError } from "../http/errors.ts";
import { fabricIdentityString, type FabricConnection } from "./fabric-connection.ts";
import type { Actor } from "../domain/types.ts";

/** Contents of network/.state/firefly.json. */
export interface FireFlyConfig {
  baseUrl: string;
  channel: string;
  chaincode: string;
  namespaceByMsp: Record<string, string>;
  listener: { name: string };
}

/** A blockchain event as FireFly indexes it from a contract listener. */
export interface FireFlyBlockchainEvent {
  id: string;
  name?: string;
  timestamp?: string;
  output?: Record<string, unknown>;
  info?: { blockNumber?: string | number; transactionId?: string; [field: string]: unknown };
}

class FireFlyRejected extends HttpError {
  readonly details: unknown;

  constructor(status: number, message: string, details: unknown) {
    super(status >= 500 ? 503 : 400, "FIREFLY_REJECTED", message);
    this.details = details;
  }
}

/**
 * Client for FireFly Core's contract API. Signing keys are selected here, server-side,
 * from the actor's enrolled Fabric identity; browsers never choose a signer.
 */
export class FireFlyClient {
  readonly config: FireFlyConfig;
  private readonly fabric: FabricConnection;
  private readonly listeners = new Map<string, string>();

  constructor(path: string, fabric: FabricConnection) {
    this.config = JSON.parse(readFileSync(path, "utf8"));
    this.fabric = fabric;
    if (
      this.config.channel !== fabric.config.channel ||
      this.config.chaincode !== fabric.config.chaincode
    )
      throw new Error("FireFly and Fabric must refer to the same channel and chaincode.");
  }

  namespaces(): string[] {
    return [...new Set(Object.values(this.config.namespaceByMsp))];
  }

  private signer(actor: Actor) {
    const identity = this.fabric.identityFor(actor);
    const namespace = this.config.namespaceByMsp[identity.mspId];
    if (!namespace)
      throw new HttpError(
        503,
        "FABRIC_IDENTITY_REQUIRED",
        "No FireFly namespace serves this identity.",
      );
    return { namespace, key: `${identity.mspId}::${fabricIdentityString(identity.certificate)}` };
  }

  async request<T = unknown>(
    namespace: string,
    path: string,
    body?: unknown,
    timeoutMs = 70_000,
  ): Promise<T> {
    let response: Response;
    try {
      response = await fetch(
        `${this.config.baseUrl}/api/v1/namespaces/${encodeURIComponent(namespace)}${path}`,
        {
          method: body ? "POST" : "GET",
          headers: { "Content-Type": "application/json" },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(timeoutMs),
        },
      );
    } catch {
      throw new HttpError(
        503,
        "FIREFLY_UNAVAILABLE",
        "FireFly is unavailable. The operation has not been confirmed.",
      );
    }
    const result = (await response.json()) as Record<string, any>;
    if (!response.ok)
      throw new FireFlyRejected(
        response.status,
        result.error || result.message || "FireFly rejected the request.",
        result,
      );
    return result as T;
  }

  async call<T = any>(
    actor: Actor,
    method: string,
    input: Record<string, string> = {},
    invoke = false,
    idempotencyKey?: string,
    timeoutMs = 70_000,
  ): Promise<T> {
    const { namespace, key } = this.signer(actor);
    const body: Record<string, unknown> = {
      key,
      location: { channel: this.config.channel, chaincode: this.config.chaincode },
      method: {
        name: `Lotus:${method}`,
        params: Object.keys(input).map((name) => ({ name, schema: { type: "string" } })),
        returns: [],
      },
      input,
    };
    if (idempotencyKey) body.idempotencyKey = idempotencyKey;
    return this.request<T>(
      namespace,
      `/contracts/${invoke ? "invoke?confirm=true" : "query"}`,
      body,
      timeoutMs,
    );
  }

  async namespaceUp(namespace: string, timeoutMs = 3_000): Promise<boolean> {
    try {
      const response = await fetch(
        `${this.config.baseUrl}/api/v1/namespaces/${encodeURIComponent(namespace)}/status`,
        { signal: AbortSignal.timeout(timeoutMs) },
      );
      return response.ok;
    } catch {
      return false;
    }
  }

  /** Checks FireFly is up and can query the chaincode as the public reader. */
  async health(): Promise<unknown> {
    const namespace = this.config.namespaceByMsp.Org1MSP ?? this.namespaces()[0] ?? "default";
    const response = await fetch(`${this.config.baseUrl}/api/v1/namespaces/${namespace}/status`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) throw new Error(`FireFly status ${response.status}`);
    await this.call(
      this.fabric.config.publicReader,
      "CommandResult",
      { requestId: `health-${randomUUID()}`, expectedDigest: "0".repeat(64) },
      false,
      undefined,
      3000,
    );
    return response.json();
  }

  /** FireFly filters events by listener id, and one namespace serves every channel. */
  private async channelListener(namespace: string): Promise<string> {
    const known = this.listeners.get(namespace);
    if (known) return known;
    const [listener] = await this.request<{ id: string }[]>(
      namespace,
      `/contracts/listeners?name=${encodeURIComponent(this.config.listener.name)}`,
      undefined,
      5_000,
    );
    if (!listener) throw new Error(`FireFly has no listener ${this.config.listener.name}.`);
    this.listeners.set(namespace, listener.id);
    return listener.id;
  }

  /** This channel's newest LotusCommitted events. Protocol ids order them by block. */
  async recentCommits(namespace: string, limit = 100): Promise<FireFlyBlockchainEvent[]> {
    const listener = await this.channelListener(namespace);
    return this.request<FireFlyBlockchainEvent[]>(
      namespace,
      `/blockchainevents?listener=${listener}&limit=${limit}&sort=-protocolid`,
      undefined,
      5_000,
    );
  }
}
