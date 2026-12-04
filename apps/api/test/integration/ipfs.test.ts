/**
 * Integration test against a running IPFS server: documents are stored there only encrypted,
 * and are decrypted only for staff allowed to read them. Skipped when IPFS is not running.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { IpfsStore } from "../../src/storage/ipfs.ts";
import { client, staffWorkspace, startService } from "../support/harness.ts";
import { ipfsApi, ipfsUnavailable } from "./services.ts";

const skip = await ipfsUnavailable();

test(
  "IPFS: documents are pinned as ciphertext and decrypted only for authorized staff",
  { skip },
  async (t) => {
    const { base } = await startService(t, { ipfsApi });
    const { staff } = await staffWorkspace(base);
    const bytes = Buffer.from("LOTUS integration certificate: signed issuer evidence.\n");
    const document = await staff.Manufacturer.call("/documents", {
      name: "integration-certificate.txt",
      mime: "text/plain",
      public: false,
      base64: bytes.toString("base64"),
    });
    assert.equal(document.status, 201, JSON.stringify(document));
    assert.equal(document.storage, "ipfs");
    assert.match(document.cid, /^b[a-z2-7]+$/);
    assert.equal(document.digest, createHash("sha256").update(bytes).digest("hex"));

    const store = new IpfsStore(ipfsApi);
    const ciphertext = await store.get(document.cid, document.ciphertextDigest);
    assert.ok(!ciphertext.includes(bytes), "IPFS holds ciphertext only");
    await assert.rejects(store.get(document.cid, "0".repeat(64)), /integrity/);

    const response = await fetch(`${base}/api/documents/${document.id}`);
    assert.equal(response.status, 403, "a private document is denied to anonymous browsers");
    const download = await staff.Manufacturer.download(`/documents/${document.id}`);
    assert.equal(download.status, 200);
    assert.ok(
      Buffer.from(await download.arrayBuffer()).equals(bytes),
      "the owner receives the decrypted bytes",
    );
    const pinned = await fetch(`${ipfsApi}/api/v0/pin/ls?arg=${document.cid}`, { method: "POST" });
    assert.equal(pinned.ok, true, "uploaded ciphertext is pinned");

    const status = await client(base).call("/ledger/status");
    assert.equal(status.ipfs.status, "up");
  },
);
