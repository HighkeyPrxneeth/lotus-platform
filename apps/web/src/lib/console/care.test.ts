// Tests for the prescriber and safety authority helpers: permit credentials and states, imported
// recall notices, and recall figures and provenance.
import { describe, expect, it } from "vitest";
import { lotFixture, recallFixture } from "@/test/care-fixtures";
import type { ImportBatch, Permit } from "@/lib/api/types";
import type { LedgerView } from "@/lib/ledger";
import { latestNotices, parseNotices, unresolvedReason } from "./notices";
import {
  parsePermitCredential,
  permitCode,
  permitCredential,
  permitLink,
} from "./permit-credential";
import { permitState, productsOf } from "./permits";
import { affectedStock, recallProvenance } from "./recall-records";
import { heatStep, largestReleased, regionsIn, HEAT_STEPS } from "./regions";
import { overallHealth, serviceRows } from "./system-status";

const permit: Permit = {
  id: "p1",
  code: "0002",
  namespace: "NDC",
  balance: "10",
  quantity: "30",
  expiry: 2_000,
  prescriberId: "org",
  holderCommit: `0x${"a".repeat(64)}`,
  boundOrgId: null,
  createdAt: 1,
};

describe("permit credentials", () => {
  const credential = permitCredential(permit, `0x${"b".repeat(64)}`, "lotus-local-v2");

  it("round-trips through a code and a link, with the secret only in the fragment", () => {
    expect(parsePermitCredential(permitCode(credential))).toEqual(credential);
    const link = permitLink(credential, "https://lotus.test");
    expect(link.split("#")[0]).toBe("https://lotus.test/patient/medicines");
    expect(parsePermitCredential(link)).toEqual(credential);
    expect(link.split("#")[0]).not.toContain("b".repeat(64));
  });

  it("rejects anything that isn't a credential", () => {
    expect(parsePermitCredential("hello")).toBeNull();
    expect(parsePermitCredential('{"v":1}')).toBeNull();
  });

  it("derives a permit's state from balance before expiry", () => {
    expect(permitState(permit, 1_000)).toBe("active");
    expect(permitState(permit, 3_000)).toBe("expired");
    expect(permitState({ ...permit, balance: "0" }, 1_000)).toBe("exhausted");
  });

  it("lists a product once, however many lots it has", () => {
    const products = productsOf([lotFixture(), lotFixture({ id: "2", recallId: "r" })]);
    expect(products).toHaveLength(1);
    expect(products[0]).toMatchObject({ lots: 2, recalledLots: 1 });
  });
});

describe("source notices", () => {
  it("accepts a list, a saved file and an openFDA response", () => {
    for (const text of ['[{"a":1}]', '{"events":[{"a":1}]}', '{"results":[{"a":1}]}'])
      expect(parseNotices(text)).toEqual({ events: [{ a: 1 }] });
  });

  it("rejects bad input in plain language", () => {
    expect(parseNotices("nope")).toHaveProperty("error");
    expect(parseNotices("[]")).toHaveProperty("error");
    expect(parseNotices('{"a":1}')).toHaveProperty("error");
    expect(parseNotices(JSON.stringify(Array(101).fill({})))).toHaveProperty("error");
  });

  it("keeps the latest import of a repeated notice", () => {
    const item = (lotIds: string[]) => ({
      source: {},
      sourceDigest: "d",
      lotIds,
      status: "unresolved" as const,
    });
    const batches: ImportBatch[] = [
      { id: "latest", items: [item(["l"])] },
      { id: "earlier", items: [item([])] },
    ];
    expect(latestNotices(batches)).toEqual([item(["l"])]);
  });

  it("says what stopped a notice from resolving", () => {
    const lots = [lotFixture()];
    expect(unresolvedReason({ code_info: "Lot ABC123" }, lots)).toMatch(/no product code/);
    expect(unresolvedReason({ product_ndc: ["0002-1433-80"], code_info: "x" }, lots)).toMatch(
      /No lot numbers/,
    );
    expect(unresolvedReason({ product_ndc: ["9"], code_info: "Lot ABC123" }, lots)).toMatch(
      /No registered lot/,
    );
  });
});

describe("recall figures", () => {
  it("keeps units and records apart", () => {
    expect(affectedStock(lotFixture(), recallFixture())).toEqual({
      registered: 1000n,
      dispensed: 120n,
      undispensed: 880n,
      records: 8,
    });
  });

  const batches: ImportBatch[] = [
    {
      id: "b",
      items: [
        {
          source: { recall_number: "D-1" },
          sourceDigest: "abc",
          lotIds: [],
          status: "unresolved",
        },
      ],
    },
  ];

  it("recognises an imported notice only by its digest", () => {
    const withDocument = { fromSignal: false, documentId: "doc" };
    expect(recallProvenance(withDocument, "abc", batches)).toMatchObject({
      kind: "imported",
      notice: "D-1",
    });
    expect(recallProvenance(withDocument, "other", batches).kind).toBe("manual");
    expect(recallProvenance(withDocument, undefined, batches).kind).toBe("manual");
  });

  it("names a patient safety signal first, and keeps a verified notice with it", () => {
    expect(recallProvenance({ fromSignal: true, documentId: "doc" }, "abc", batches)).toMatchObject(
      { kind: "signal", notice: "D-1" },
    );
  });
});

describe("heat scale", () => {
  const releases = [
    {
      recallId: "r",
      cells: [
        { region: 3, records: 40, suppressed: false },
        { region: 1, records: null, suppressed: true },
      ],
    },
    { recallId: "s", cells: [{ region: 2, records: 5, suppressed: false }] },
  ];

  it("aligns regions and ignores suppressed cells", () => {
    expect(regionsIn(releases)).toEqual([1, 2, 3]);
    expect(largestReleased(releases)).toBe(40);
  });

  it("spans the released range", () => {
    expect(heatStep(5, 40)).toBe(0);
    expect(heatStep(40, 40)).toBe(HEAT_STEPS - 1);
    expect(heatStep(5, 5)).toBe(HEAT_STEPS - 1);
  });
});

describe("system status", () => {
  const fabric: LedgerView = {
    mode: "fabric",
    network: "lotus",
    channel: "lotus-channel",
    chaincode: "lotus",
    height: 42,
    peers: [
      { name: "peer0", org: "Org1", status: "up" },
      { name: "peer1", org: "Org2", status: "down" },
    ],
    firefly: { status: "up", namespaces: ["default"] },
    checkedAt: 1,
    source: "ledger",
  };

  it("reports a failing peer instead of a healthy ledger", () => {
    const rows = serviceRows(fabric, undefined);
    expect(rows.map((row) => row.id)).toEqual(["ledger", "peers", "firefly"]);
    expect(rows[0]?.facts).toContainEqual({ label: "Channel", value: "lotus-channel" });
    expect(rows[1]?.detail).toBe("1 of 2 peers responding.");
    expect(overallHealth(rows).ok).toBe(false);
  });

  it("shows an unused gateway as off, not as healthy or broken", () => {
    const local: LedgerView = { ...fabric, mode: "local", peers: [], firefly: undefined };
    const rows = serviceRows(local, undefined);
    expect(rows.find((row) => row.id === "firefly")?.health).toBe("off");
    expect(overallHealth(rows).ok).toBe(true);
  });
});
