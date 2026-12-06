// Tests for document downloads: what a HEAD request (headers only) reads.
import assert from "node:assert/strict";
import { test } from "node:test";
import { staffWorkspace, startService } from "./support/harness.ts";

test("HEAD answers a document's recorded digest without reading or decrypting its bytes", async (t) => {
  // The spoiled download below is logged as a server fault; keep the test output quiet.
  t.mock.method(console, "error", () => {});
  const { base, service } = await startService(t);
  const { staff } = await staffWorkspace(base);
  const upload = await staff.Manufacturer.call("/documents", {
    name: "certificate.txt",
    mime: "text/plain",
    public: true,
    base64: Buffer.from("Verified laboratory certificate").toString("base64"),
  });
  assert.equal(upload.status, 201);
  // Spoil the stored ciphertext. A request that decrypts the file now fails; one that answers
  // from the document's record does not.
  service.db
    .prepare("UPDATE documents SET bytes=? WHERE id=?")
    .run(Buffer.from("spoiled"), upload.id);

  const head = await fetch(`${base}/api/documents/${upload.id}`, { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("x-content-sha256"), upload.digest);
  const get = await fetch(`${base}/api/documents/${upload.id}`);
  assert.notEqual(get.status, 200, "a full download still decrypts and checks the bytes");
});

test("a document's digest comes from the ledger record, not the API's own copy", async (t) => {
  t.mock.method(console, "error", () => {});
  const { base, service } = await startService(t);
  const { staff } = await staffWorkspace(base);
  const upload = await staff.Manufacturer.call("/documents", {
    name: "certificate.txt",
    mime: "text/plain",
    public: true,
    base64: Buffer.from("Verified laboratory certificate").toString("base64"),
  });
  // Change the API's own copy of the digest; the ledger's record is what counts.
  service.db.prepare("UPDATE documents SET digest=? WHERE id=?").run("0".repeat(64), upload.id);

  const head = await fetch(`${base}/api/documents/${upload.id}`, { method: "HEAD" });
  assert.equal(head.headers.get("x-content-sha256"), upload.digest);
  const get = await fetch(`${base}/api/documents/${upload.id}`);
  assert.equal(get.status, 200, "the bytes still match the ledger's digest");
  assert.equal(await get.text(), "Verified laboratory certificate");
});
