// Tests for document downloads: what a HEAD request (headers only) reads.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { LocalLedger } from "../src/ledger/local.ts";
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

test("a stored digest that disagrees with the ledger record is refused, not served", async (t) => {
  const { base, service } = await startService(t);
  const { staff } = await staffWorkspace(base);
  const upload = await staff.Manufacturer.call("/documents", {
    name: "certificate.txt",
    mime: "text/plain",
    public: true,
    base64: Buffer.from("Verified laboratory certificate").toString("base64"),
  });
  const head = await fetch(`${base}/api/documents/${upload.id}`, { method: "HEAD" });
  assert.equal(head.headers.get("x-content-sha256"), upload.digest, "the ledger's digest");

  // Change the API's own copy of the digest: the two no longer describe the same file.
  service.db.prepare("UPDATE documents SET digest=? WHERE id=?").run("0".repeat(64), upload.id);
  for (const method of ["HEAD", "GET"])
    assert.equal((await fetch(`${base}/api/documents/${upload.id}`, { method })).status, 409);
});

test("a ledger record whose owner no longer matches the stored file is not served", async (t) => {
  const { base, service } = await startService(t);
  const { staff } = await staffWorkspace(base);
  const upload = await staff.Manufacturer.call("/documents", {
    name: "batch-record.txt",
    mime: "text/plain",
    public: false,
    base64: Buffer.from("Private batch record").toString("base64"),
  });
  // A record overwritten by another organization, as a ledger may already hold: made public and
  // claimed by the distributor.
  const { repository } = service.ledger as LocalLedger;
  const record = repository.read<Record<string, unknown>>(`document:${upload.id}`)!;
  const distributor = await staff.Distributor.call("/workspace");
  repository.write(`document:${upload.id}`, {
    ...record,
    public: true,
    ownerOrgId: distributor.user.orgId,
  });

  const anonymous = await fetch(`${base}/api/documents/${upload.id}`);
  assert.equal(anonymous.status, 409);
  const body = (await anonymous.json()) as { error: { code: string } };
  assert.equal(body.error.code, "DOCUMENT_MISMATCH");
});
