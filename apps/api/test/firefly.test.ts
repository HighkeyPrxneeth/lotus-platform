// Tests for the FireFly client's handling of what comes back over HTTP, with fetch stubbed out.
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { FabricConnection } from "../src/ledger/fabric-connection.ts";
import { FireFlyClient } from "../src/ledger/firefly.ts";

/** A client for one namespace, `namespace`, with just enough Fabric settings to construct. */
function fireflyClient(namespace = "lotus") {
  const path = join(mkdtempSync(join(tmpdir(), "lotus-firefly-test-")), "firefly.json");
  writeFileSync(
    path,
    JSON.stringify({
      baseUrl: "http://firefly.test",
      channel: "lotus",
      chaincode: "lotus",
      namespaceByMsp: { Org1MSP: namespace },
      listener: { name: "lotus-commits" },
    }),
  );
  const fabric = { config: { channel: "lotus", chaincode: "lotus" } } as FabricConnection;
  return new FireFlyClient(path, fabric);
}

test("an answer that is not JSON is treated like no answer: outcome unknown", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("<html>Bad gateway</html>", { status: 502 }),
  );
  await assert.rejects(fireflyClient().request("lotus", "/status"), {
    code: "FIREFLY_UNAVAILABLE",
    status: 503,
  });
});
