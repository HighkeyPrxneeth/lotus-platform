// Tests for the chaincode's key-value store, especially listing keys by prefix.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { ChaincodeStub } from "fabric-shim";
import { FabricRepository } from "../src/repository.ts";

/**
 * A stand-in for Fabric's world state. Like Fabric's state database it orders keys by their UTF-8
 * bytes (not by JavaScript's UTF-16 units), and a range scan returns keys from `start` up to but
 * not including `end`.
 */
function stubWithKeys(keys: string[]): ChaincodeStub {
  const byUtf8 = (a: string, b: string) => Buffer.compare(Buffer.from(a), Buffer.from(b));
  return {
    getStateByRange: async function* (start: string, end: string) {
      for (const key of [...keys].sort(byUtf8))
        if (byUtf8(key, start) >= 0 && (end === "" || byUtf8(key, end) < 0))
          yield { key, value: Buffer.from(JSON.stringify({ key })) };
    },
  } as unknown as ChaincodeStub;
}

/** U+FFFF, the last character JavaScript stores in a single UTF-16 unit. */
const U_FFFF = String.fromCharCode(0xffff);

it("list(prefix) includes keys with characters above U+FFFF, such as emoji", async () => {
  const keys = ["document:a", "document:\u{1F600}", `document:${U_FFFF}`];
  const repo = new FabricRepository(stubWithKeys([...keys, "documents", "lot:1"]));
  assert.deepEqual(Object.keys(await repo.list("document:")).sort(), [...keys].sort());
});
