// Tests for the supply chain rules: lot states, quantity checks, returns, stock buckets and what
// accepting or rejecting a shipment does.
import { describe, expect, it } from "vitest";
import {
  lotFixture,
  pharmacist,
  shipmentFixture,
  stockFixture,
  workspaceFor,
} from "@/test/fixtures";
import {
  bucketValues,
  decisionImpact,
  expiresSoon,
  lotState,
  quantityError,
  returnLimit,
  returnSource,
} from "./supply";

const NOW = 2_000_000_000;

describe("lot state", () => {
  it("puts a recall ahead of expiry", () => {
    expect(lotState({ recallId: "r1", expiry: NOW - 1 }, NOW)).toBe("recalled");
    expect(lotState({ expiry: NOW - 1 }, NOW)).toBe("expired");
    expect(lotState({ expiry: NOW + 1 }, NOW)).toBe("active");
  });

  it("flags lots within 90 days, not expired ones", () => {
    expect(expiresSoon({ expiry: NOW + 89 * 86_400 }, NOW)).toBe(true);
    expect(expiresSoon({ expiry: NOW + 91 * 86_400 }, NOW)).toBe(false);
    expect(expiresSoon({ expiry: NOW - 10 }, NOW)).toBe(false);
  });
});

describe("quantityError", () => {
  it("applies the ledger's rule inline", () => {
    expect(quantityError("")).toBe("Enter a quantity.");
    expect(quantityError("1.5")).toMatch(/whole/);
    expect(quantityError("0")).toMatch(/at least 1/);
    expect(quantityError("1".repeat(19))).toMatch(/too large/);
    expect(quantityError("12")).toBeUndefined();
  });

  it("names the limit when a quantity is over it", () => {
    expect(quantityError("6", 5n)).toBe("Only 5 units are available.");
    expect(quantityError("2", 1n)).toBe("Only 1 unit is available.");
    expect(quantityError("5", 5n)).toBeUndefined();
  });
});

describe("returns draw from one bucket", () => {
  const stock = stockFixture({ available: "40", quarantine: "15" });

  it("prefers quarantine whenever it covers the quantity", () => {
    expect(returnSource(stock, 15n)).toBe("quarantine");
    expect(returnSource(stock, 16n)).toBe("available");
  });

  it("is capped by the larger bucket", () => {
    expect(returnLimit(stock)).toBe(40n);
    expect(returnLimit(stockFixture({ available: "2", quarantine: "15" }))).toBe(15n);
  });
});

describe("bucketValues", () => {
  it("counts a pharmacy's return in transit once", () => {
    const values = bucketValues(stockFixture({ inTransit: "20", returned: "27" }));
    expect(values.inTransit).toBe(20n);
    expect(values.returned).toBe(7n);
  });
});

describe("decisionImpact", () => {
  const workspace = {
    ...workspaceFor(pharmacist),
    lots: [lotFixture()],
    stocks: [stockFixture({ available: "10", quarantine: "1" })],
  };

  it("adds accepted units to available stock", () => {
    const impact = decisionImpact(workspace, shipmentFixture(), "accept");
    expect(impact.changes[0]).toMatchObject({ before: 10n, after: 260n });
    expect(impact.diverted).toBeUndefined();
  });

  it("leaves your stock alone on rejection", () => {
    const impact = decisionImpact(workspace, shipmentFixture(), "reject");
    expect(impact.changes.every((change) => change.before === change.after)).toBe(true);
  });

  it("diverts recalled stock and returns into quarantine", () => {
    const recalled = { ...workspace, lots: [lotFixture({ recallId: "r1" })] };
    const impact = decisionImpact(recalled, shipmentFixture(), "accept");
    expect(impact.diverted).toBe("recalled");
    expect(impact.changes[0]).toMatchObject({ before: 10n, after: 10n });
    expect(impact.changes[1]).toMatchObject({ before: 1n, after: 251n });
    const returned = decisionImpact(workspace, shipmentFixture({ kind: "return" }), "accept");
    expect(returned.diverted).toBe("return");
  });
});
