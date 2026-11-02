import type { ChaincodeStub } from "fabric-shim";
import type { Repository } from "@lotus/domain";

/** Upper bound for prefix range scans: no key character sorts above U+FFFF in Fabric's UTF-8 ordering. */
const RANGE_END = "￿";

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
