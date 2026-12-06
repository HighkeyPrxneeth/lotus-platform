// Tests for reading the codes a pharmacist scans at the counter, and batch failure messages.
import { describe, expect, it } from "vitest";
import { CodeError, batchFailure, parsePatientCode, parsePermitCredential } from "./counter-code";

const permitSecret = `0x${"ab".repeat(32)}`;
const valid = { v: 2, permitId: "p1", permitSecret, commitment: "1234", index: 0, network: "n1" };

describe("parsePatientCode", () => {
  it("keeps only what the dispense needs", () => {
    expect(parsePatientCode(JSON.stringify(valid), "n1")).toEqual({
      permitId: "p1",
      permitSecret,
      commitment: "1234",
    });
  });

  it("accepts a code that names no network", () => {
    const { network: _network, ...code } = valid;
    expect(parsePatientCode(JSON.stringify(code), "n1").permitId).toBe("p1");
  });

  it("refuses another network, malformed codes and plain text", () => {
    expect(() => parsePatientCode(JSON.stringify(valid), "n2")).toThrow(/different LOTUS network/);
    expect(() => parsePatientCode(JSON.stringify({ ...valid, commitment: "x" }), "n1")).toThrow(
      CodeError,
    );
    expect(() => parsePatientCode("hello", "n1")).toThrow(CodeError);
  });
});

describe("parsePermitCredential", () => {
  it("takes a vault credential or a one-time code", () => {
    expect(parsePermitCredential(JSON.stringify({ id: "p1", permitSecret }), "n1").permitId).toBe(
      "p1",
    );
    expect(parsePermitCredential(JSON.stringify(valid), "n1").permitId).toBe("p1");
  });

  it("refuses anything without a well-formed secret", () => {
    expect(() =>
      parsePermitCredential(JSON.stringify({ id: "p1", permitSecret: "0x12" }), "n1"),
    ).toThrow(CodeError);
  });
});

describe("batchFailure", () => {
  it("reads the failing item from the ledger's message", () => {
    expect(batchFailure("Item 2: Quantity exceeds the prescription balance.")).toEqual({
      item: 2,
      reason: "Quantity exceeds the prescription balance.",
    });
    expect(batchFailure("Service unavailable")).toBeNull();
  });
});
