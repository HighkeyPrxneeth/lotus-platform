// Tests for small pure helpers used across the app: pack codes, the custody trail, verify
// outcomes and formatting.
import { describe, expect, it } from "vitest";
import { middleTruncate } from "@/design/components/Hash";
import { custodySteps } from "@/lib/console/custody";
import { commandLabel } from "@/lib/console/commands";
import { formatQuantity } from "./format";
import { PackCodeError, packLink, parsePackCode } from "@/lib/console/pack-code";
import { verifyOutcome, lotOutcome } from "@/features/verify/outcome";
import { ApiError } from "@/lib/api/client";
import type { PublicLot } from "@/lib/api/types";

describe("parsePackCode", () => {
  it("reads JSON pack codes and defaults the namespace to NDC", () => {
    expect(parsePackCode('{"code":"0093-3109","lotNumber":"A24117"}')).toEqual({
      code: "0093-3109",
      lotNumber: "A24117",
      namespace: "NDC",
    });
  });

  it("reads verify links, including the ndc alias", () => {
    expect(parsePackCode("https://x.test/verify?ndc=1&lot=L9&namespace=GTIN")).toEqual({
      code: "1",
      lotNumber: "L9",
      namespace: "GTIN",
    });
  });

  it("round-trips through packLink", () => {
    const pack = { code: "0093-3109", lotNumber: "A 1/2", namespace: "LOCAL" as const };
    expect(parsePackCode(packLink(pack, "https://x.test"))).toEqual(pack);
  });

  it("rejects codes without a product and lot or with an unknown namespace", () => {
    expect(() => parsePackCode("hello")).toThrow(PackCodeError);
    expect(() => parsePackCode('{"code":"1","lotNumber":"2","namespace":"ISBN"}')).toThrow(
      PackCodeError,
    );
  });
});

describe("custodySteps", () => {
  it("summarizes each forward leg and withholds dispensing on public pages", () => {
    const steps = custodySteps(
      [
        { fromRole: "manufacturer", toRole: "distributor", status: "accepted" },
        { fromRole: "distributor", toRole: "pharmacy", status: "accepted" },
        { fromRole: "distributor", toRole: "pharmacy", status: "pending" },
        { fromRole: "pharmacy", toRole: "distributor", status: "pending" },
      ],
      { dispensed: "withheld" },
    );
    expect(steps.map((step) => step.state)).toEqual([
      "accepted",
      "accepted",
      "accepted",
      "withheld",
    ]);
    expect(steps[2]?.label).toBe("1 accepted · 1 in transit");
  });

  it("infers the distributor leg from stock the distributor sent on", () => {
    const steps = custodySteps(
      [{ fromRole: "distributor", toRole: "pharmacy", status: "accepted" }],
      {
        dispensed: 0,
      },
    );
    expect(steps[1]).toMatchObject({ state: "accepted", label: "Held stock" });
  });

  it("never claims dispensing before a pharmacy has accepted stock", () => {
    const steps = custodySteps(
      [{ fromRole: "manufacturer", toRole: "distributor", status: "pending" }],
      {
        dispensed: "withheld",
      },
    );
    expect(steps.map((step) => step.state)).toEqual(["accepted", "pending", "none", "none"]);
  });
});

describe("verify outcomes", () => {
  const lot: PublicLot = {
    id: "0x1",
    name: "Amoxicillin",
    code: "1",
    namespace: "NDC",
    lotNumber: "A",
    expiry: 2_000,
    registeredAt: 1,
    manufacturer: "Acme",
  };
  const result = (matches: PublicLot[]) => ({ matches, custody: [], recalls: [], checkedAt: 0 });

  it("distinguishes registered, expired, recalled and not found", () => {
    expect(verifyOutcome(result([lot]), null, 1_000)).toBe("registered");
    expect(verifyOutcome(result([lot]), null, 3_000)).toBe("expired");
    expect(verifyOutcome(result([{ ...lot, recallId: "r1" }]), null, 3_000)).toBe("recalled");
    expect(verifyOutcome(result([]), null)).toBe("not-found");
    expect(lotOutcome({ ...lot, recallId: "r1" }, 1_000)).toBe("recalled");
  });

  it("separates offline from other failures", () => {
    expect(verifyOutcome(undefined, new ApiError("NETWORK_ERROR", 0))).toBe("offline");
    expect(verifyOutcome(undefined, new ApiError("REQUEST_FAILED", 500))).toBe("unknown");
    expect(verifyOutcome(undefined, null)).toBeNull();
  });
});

describe("formatting", () => {
  it("middle-truncates long identifiers and keeps short ones", () => {
    expect(middleTruncate("0x8f3a91c2e4b7d06ab21c")).toBe("0x8f3a…b21c");
    expect(middleTruncate("A24117")).toBe("A24117");
  });

  it("formats bigint quantity strings", () => {
    expect(formatQuantity("12480")).toBe((12480).toLocaleString());
    expect(formatQuantity("not a number")).toBe("not a number");
  });

  it("labels known and unknown ledger commands", () => {
    expect(commandLabel("registerLot")).toBe("Lot registered");
    expect(commandLabel("rotateKeys")).toBe("Rotate keys");
  });
});
