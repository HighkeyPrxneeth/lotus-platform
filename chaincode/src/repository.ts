// The domain engine's key-value store, backed by the Fabric world state (the ledger's current
// values).
import type { ChaincodeStub } from "fabric-shim";
import type { Repository } from "@lotus/domain";

/**
 * Upper bound for prefix range scans. In Fabric's UTF-8 key order, U+FFFF sorts after every
 * character below it, so `prefix + RANGE_END` covers every key under `prefix` whose next character
 * is below U+FFFF. (Characters above U+FFFF, such as emoji, sort after it and fall outside.)
 */
const RANGE_END = "\uFFFF";

/** Domain `Repository` backed by Fabric world state. Values are JSON documents. */
export class FabricRepository implements Repository {
  readonly #stub: ChaincodeStub;

  constructor(stub: ChaincodeStub) {
    this.#stub = stub;
  }

  async get<T>(key: string): Promise<T | null> {
    const bytes = await this.#stub.getState(key);
    return bytes.length ? (JSON.parse(Buffer.from(bytes).toString()) as T) : null;
  }

  async put(key: string, value: unknown): Promise<void> {
    await this.#stub.putState(key, Buffer.from(JSON.stringify(value)));
  }

  async delete(key: string): Promise<void> {
    await this.#stub.deleteState(key);
  }

  /** Every entity whose key starts with `prefix`, keyed by full key. Never scans the whole state. */
  async list<T>(prefix: string): Promise<Record<string, T>> {
    if (!prefix) throw new Error("A key prefix is required; use a specific prefix such as 'lot:'.");
    const entities: Record<string, T> = {};
    for await (const { key, value } of this.#stub.getStateByRange(prefix, prefix + RANGE_END))
      entities[key] = JSON.parse(Buffer.from(value).toString()) as T;
    return entities;
  }
}
