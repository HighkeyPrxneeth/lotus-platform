import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { commitmentAt, newPatientSecret, newPermit } from "@lotus/zk";
import type { LocalLedger } from "../src/ledger/local.ts";
import { client, inOneDay, staffWorkspace, startService } from "./support/harness.ts";

const OPERATIONAL_LOT_FIELDS = [
  "manufacturerId",
  "quantity",
  "dispensedUnits",
  "dispenseRecords",
  "reportCount",
  "severitySum",
  "safetySignal",
  "currentSegment",
];

test("custody, dispensing and permits through the local ledger", async (t) => {
  const { base, service } = await startService(t);
  const workspace = await staffWorkspace(base);
  const { operator, orgs, staff } = workspace;
  const anonymous = client(base);
  const mfr = staff.Manufacturer;
  const dist = staff.Distributor;
  const pharm = staff["Pharmacy A"];
  const pharmB = staff["Pharmacy B"];
  let lot: Record<string, any>;
  let permit: Record<string, any>;
  const credential = newPermit();
  const secret = newPatientSecret();

  await t.test("document bytes, lot registration and idempotent initial issuance", async () => {
    const doc = await mfr.call("/documents", {
      name: "certificate.txt",
      mime: "text/plain",
      public: true,
      base64: Buffer.from("Verified laboratory certificate").toString("base64"),
    });
    assert.equal(doc.status, 201);
    const payload = {
      name: "Test medicine",
      namespace: "NDC",
      code: "0002-1433-80",
      lotNumber: "REAL-TEST-1",
      quantity: "1000",
      expiry: inOneDay(),
      documentId: doc.id,
    };
    const id = randomUUID();
    const result = await mfr.command("registerLot", payload, id);
    assert.equal(result.status, 200);
    lot = result.result.lot;
    assert.equal((await mfr.command("registerLot", payload, id)).result.lot.id, lot.id);
    assert.equal((await mfr.command("registerLot", { ...payload, quantity: "9" }, id)).status, 409);
    assert.equal((await mfr.command("registerLot", payload)).error.code, "LOT_EXISTS");
    for (const published of [
      (await anonymous.call("/public/feed")).lots.find((l: { id: string }) => l.id === lot.id),
      (await anonymous.call(`/public/verify?code=${lot.code}&lot=${lot.lotNumber}`)).matches[0],
    ]) {
      assert.equal(published.manufacturer, "Manufacturer");
      for (const field of OPERATIONAL_LOT_FIELDS)
        assert.equal(
          Object.hasOwn(published, field),
          false,
          `${field} must stay out of anonymous responses`,
        );
    }
    const response = await fetch(`${base}/api/documents/${doc.id}`);
    assert.equal(await response.text(), "Verified laboratory certificate");
    assert.equal(response.headers.get("x-content-sha256"), doc.digest);
  });

  await t.test(
    "two-sided supply chain, wrong recipient and rejected shipment restoration",
    async () => {
      const first = await mfr.command("ship", {
        lotId: lot.id,
        toOrgId: orgs.Distributor,
        quantity: "400",
      });
      const id = first.result.shipment.id;
      assert.equal(
        (await pharm.command("receive", { shipmentId: id, action: "accept" })).status,
        403,
      );
      assert.equal((await dist.call("/workspace")).stocks.length, 0);
      assert.equal(
        (await dist.command("receive", { shipmentId: id, action: "accept" })).status,
        200,
      );
      assert.equal(
        (await dist.command("receive", { shipmentId: id, action: "accept" })).error.code,
        "SHIPMENT_RESOLVED",
      );
      const second = await dist.command("ship", {
        lotId: lot.id,
        toOrgId: orgs["Pharmacy A"],
        quantity: "200",
      });
      assert.equal(
        (
          await pharm.command("receive", {
            shipmentId: second.result.shipment.id,
            action: "accept",
          })
        ).status,
        200,
      );
      const rejected = await dist.command("ship", {
        lotId: lot.id,
        toOrgId: orgs["Pharmacy B"],
        quantity: "20",
      });
      await pharmB.command("receive", {
        shipmentId: rejected.result.shipment.id,
        action: "reject",
      });
      assert.equal((await dist.call("/workspace")).stocks[0].available, "200");
      const custody = (await anonymous.call(`/public/verify?code=${lot.code}&lot=${lot.lotNumber}`))
        .custody;
      assert.ok(custody.length >= 3);
      for (const leg of custody)
        assert.deepEqual(Object.keys(leg).sort(), ["day", "fromRole", "lotId", "status", "toRole"]);
    },
  );

  await t.test(
    "prescription, atomic fills, invalid batch rollback and network-safe uniqueness",
    async () => {
      const issued = await staff.Clinic.command("issuePermit", {
        code: lot.code,
        namespace: "NDC",
        quantity: "60",
        expiry: Math.floor(Date.now() / 1000) + 3600,
        holderCommit: credential.holderCommit,
      });
      permit = issued.result.permit;
      const payload = {
        lotId: lot.id,
        permitId: permit.id,
        permitSecret: credential.permitSecret,
        quantity: "30",
        commitment: commitmentAt(secret, 0).toString(),
      };
      const invalid = await pharm.command("dispenseBatch", {
        items: [
          payload,
          { ...payload, quantity: "90", commitment: commitmentAt(secret, 1).toString() },
        ],
      });
      assert.equal(invalid.error.code, "PERMIT_EXHAUSTED");
      assert.equal((await pharm.call("/workspace")).stocks[0].available, "200");
      const fill = await pharm.command("dispense", payload);
      assert.equal(fill.status, 200);
      assert.ok(fill.result.receipt.signature, "dispense receipts are signed");
      const receipt = await pharm.call(`/receipts/${fill.result.receipt.id}`);
      assert.equal(receipt.receipt.signature.length > 0, true);
      assert.equal((await mfr.call(`/receipts/${fill.result.receipt.id}`)).status, 403);
      assert.equal((await pharm.command("dispense", payload)).error.code, "COMMITMENT_REUSED");
      assert.equal(
        (
          await pharmB.command("dispense", {
            ...payload,
            quantity: "1",
            commitment: commitmentAt(secret, 2).toString(),
          })
        ).error.code,
        "PHARMACY_BINDING",
      );
      const view = await pharm.call("/workspace");
      assert.equal(view.stocks[0].available, "170");
      assert.equal(view.permits[0].balance, "30");
      assert.equal((await staff.Authority.call("/workspace")).receipts.length, 0);
      await service.sealer.flush();
      const feed = await anonymous.call("/public/feed");
      assert.ok(feed.leaves.length);
      assert.equal(feed.pending.length, 0);
      assert.equal(feed.leaves[0].region, undefined);
      assert.equal(feed.leaves[0].orgId, undefined);
      assert.equal(feed.leaves[0].quantity, undefined);
    },
  );

  await t.test("returns, rejection and shrinkage preserve closure", async () => {
    const result = await pharm.command("ship", {
      lotId: lot.id,
      toOrgId: orgs.Distributor,
      quantity: "10",
      kind: "return",
      reason: "Quality return",
    });
    await dist.command("receive", { shipmentId: result.result.shipment.id, action: "reject" });
    let stock = (await pharm.call("/workspace")).stocks[0];
    assert.equal(stock.returned, "0");
    assert.equal(stock.available, "170");
    assert.equal(
      (await pharm.command("shrinkage", { lotId: lot.id, quantity: "5", reason: "Damaged units" }))
        .status,
      200,
    );
    stock = (await pharm.call("/workspace")).stocks[0];
    assert.equal(stock.shrinkage, "5");
    assert.equal(stock.available, "165");
  });

  await t.test("credentialed permit transfer and scoped durable drafts", async () => {
    const transfer = () =>
      pharm.command("transferPermit", {
        permitId: permit.id,
        toOrgId: orgs["Pharmacy B"],
        permitSecret: credential.permitSecret,
      });
    assert.equal((await transfer()).status, 200);
    assert.equal((await transfer()).status, 403);
    await pharm.call(
      "/drafts/private-draft",
      { items: [{ permitSecret: credential.permitSecret }] },
      "PUT",
    );
    assert.equal((await pharm.call("/drafts/private-draft")).draft.items.length, 1);
    assert.equal((await pharmB.call("/drafts/private-draft")).draft, null);
    const stored = service.db.prepare("SELECT value FROM drafts").all() as { value: string }[];
    assert.ok(
      stored.every((row) => !Buffer.from(row.value, "base64").includes(credential.permitSecret)),
    );
  });

  await t.test(
    "state persists in SQLite and the audit journal holds no sensitive input",
    async () => {
      const audit = await operator.call("/audit");
      assert.ok(audit.rows.length > 10);
      assert.ok(!JSON.stringify(audit).includes(credential.permitSecret));
      assert.equal((await mfr.call("/audit")).status, 403);
      const { repository } = service.ledger as LocalLedger;
      assert.equal(
        (await repository.get<{ boundOrgId: string }>(`permit:${permit.id}`))?.boundOrgId,
        orgs["Pharmacy B"],
      );
    },
  );
});
