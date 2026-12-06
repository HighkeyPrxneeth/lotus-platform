// Client for Hyperledger FireFly's REST API. FireFly is middleware that submits Fabric
// transactions for us and keeps a searchable index of the events they emit; this client
// calls the Lotus chaincode through it and reads LotusCommitted events back.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { HttpError } from "../http/errors.ts";
import { fabricIdentityString, type FabricConnection } from "./fabric-connection.ts";
import type { Actor } from "../types.ts";

/** Contents of network/.state/firefly.json. */
export interface FireFlyConfig {
  baseUrl: string;
  channel: string;
  chaincode: string;
  /** Which FireFly namespace (an isolated workspace inside FireFly) serves each organization. */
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

/** Options for one chaincode call through FireFly. */
interface ContractCall {
  /** true submits a transaction (invoke); false only reads (query). */
  invoke: boolean;
  idempotencyKey?: string;
  timeoutMs?: number;
}

/**
 * FireFly answered with an error. Its server errors become 503 (try again later) and the
 * rest 400; FireFly's whole reply is kept in `details`.
 */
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
  /** Contract listener ids already looked up, by namespace. */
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

  /** Every namespace in use, once each (several organizations may share one). */
  namespaces(): string[] {
    return [...new Set(Object.values(this.config.namespaceByMsp))];
  }

  /**
   * The namespace and signing key for an actor. FireFly names a Fabric signer as
   * `<MSP>::<Fabric identity id>`, where the MSP (membership service provider) is the
   * organization that issued the actor's certificate.
   */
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

  /** Sends one request to a namespace's API: a POST when there is a body, else a GET. */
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
      // No answer at all (down, unreachable or too slow): whether it acted is unknown.
      throw new HttpError(
        503,
        "FIREFLY_UNAVAILABLE",
        "FireFly is unavailable. The operation has not been confirmed.",
      );
    }
    // Read the body as text first: a proxy in front of FireFly may answer with an HTML error page.
    // An answer that can't be read leaves the outcome as unknown as no answer at all.
    let result: Record<string, any>;
    try {
      result = JSON.parse(await response.text());
    } catch {
      throw new HttpError(
        503,
        "FIREFLY_UNAVAILABLE",
        "FireFly sent an answer that could not be read. The operation has not been confirmed.",
      );
    }
    if (!response.ok)
      throw new FireFlyRejected(
        response.status,
        result.error || result.message || "FireFly rejected the request.",
        result,
      );
    return result as T;
  }

  /** Calls a read-only chaincode function through FireFly's query endpoint. Nothing is written. */
  query<T = any>(
    actor: Actor,
    method: string,
    input: Record<string, string> = {},
    timeoutMs?: number,
  ): Promise<T> {
    return this.callContract<T>(actor, method, input, { invoke: false, timeoutMs });
  }

  /**
   * Submits a chaincode transaction through FireFly's invoke endpoint and waits for FireFly
   * to confirm the outcome, returning FireFly's operation record. FireFly remembers every
   * idempotency key and never submits the same key twice.
   */
  invoke<T = any>(
    actor: Actor,
    method: string,
    input: Record<string, string>,
    { idempotencyKey }: { idempotencyKey?: string } = {},
  ): Promise<T> {
    return this.callContract<T>(actor, method, input, { invoke: true, idempotencyKey });
  }

  /** Builds FireFly's contract request: which channel, chaincode and function, signed by whom. */
  private async callContract<T>(
    actor: Actor,
    method: string,
    input: Record<string, string>,
    { invoke, idempotencyKey, timeoutMs = 70_000 }: ContractCall,
  ): Promise<T> {
    const { namespace, key } = this.signer(actor);
    const body: Record<string, unknown> = {
      key,
      location: { channel: this.config.channel, chaincode: this.config.chaincode },
      method: {
        // "<contract>:<function>": Lotus is the contract's name inside the chaincode.
        name: `Lotus:${method}`,
        // Every argument is a string, passed in the order of `input`'s keys.
        params: Object.keys(input).map((name) => ({ name, schema: { type: "string" } })),
        returns: [],
      },
      input,
    };
    if (idempotencyKey) body.idempotencyKey = idempotencyKey;
    // confirm=true makes FireFly answer only once the transaction is in a block (or failed).
    const endpoint = invoke ? "invoke?confirm=true" : "query";
    return this.request<T>(namespace, `/contracts/${endpoint}`, body, timeoutMs);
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

  /**
   * Checks FireFly is up and can query the chaincode as the public reader. The query asks
   * about a made-up request id, so the answer is simply "not found", which still proves the
   * whole path (FireFly, peer and chaincode) works.
   */
  async health(): Promise<unknown> {
    const namespace = this.config.namespaceByMsp.Org1MSP ?? this.namespaces()[0] ?? "default";
    const statusUrl = `${this.config.baseUrl}/api/v1/namespaces/${encodeURIComponent(namespace)}/status`;
    const response = await fetch(statusUrl, {
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) throw new Error(`FireFly status ${response.status}`);
    await this.query(
      this.fabric.config.publicReader,
      "CommandResult",
      { requestId: `health-${randomUUID()}`, expectedDigest: "0".repeat(64) },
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
