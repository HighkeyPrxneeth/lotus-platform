// Tests for what the patient and guardian apps accept: prescription permits, signed receipts and
// guardian share handovers.
import { canonical } from "@lotus/domain/crypto";
import { keccak256 } from "ethers";
import { beforeAll, describe, expect, it } from "vitest";
import type { PublicFeed, SignedReceipt } from "@/lib/api/types";
import {
  checkSharePair,
  handoverFor,
  handoverLink,
  keptReceipt,
  parseHandover,
  readCredential,
  verifyReceipt,
  type GuardianHandover,
} from "./credentials";
import { bytesToBase64 } from "@/lib/encoding";
import { permitLink, type PermitCredential } from "@/lib/console/permit-credential";
import type { GuardianArrangement } from "./vault";

const permitSecret = `0x${"ab".repeat(32)}`;
const permit = {
  v: 2,
  id: "permit-1",
  code: "0002-1433-80",
  namespace: "NDC",
  quantity: "30",
  balance: "30",
  expiry: 4_000_000_000,
  prescriberId: "org-1",
  permitSecret,
  holderCommit: keccak256(permitSecret),
  network: "lotus-local",
};

describe("readCredential", () => {
  it("accepts a prescriber's permit and keeps only what the vault needs", () => {
    const result = readCredential(JSON.stringify(permit), "lotus-local");
    if (result.kind !== "permit") throw new Error("expected a permit");
    expect(result.permit.id).toBe("permit-1");
    expect(result.permit).not.toHaveProperty("prescriberId");
  });

  it("accepts the private link a prescriber sends, and a bare fragment of it", () => {
    const link = permitLink(permit as unknown as PermitCredential, "https://lotus.test");
    expect(readCredential(link, "lotus-local").kind).toBe("permit");
    expect(readCredential(new URL(link).hash, "lotus-local").kind).toBe("permit");
    expect(() => readCredential("#permit=%%%", "lotus-local")).toThrow("damaged");
  });

  it("rejects a permit whose secret doesn't open its holder commitment", () => {
    const forged = { ...permit, permitSecret: `0x${"cd".repeat(32)}` };
    expect(() => readCredential(JSON.stringify(forged))).toThrow("damaged");
  });

  it("rejects permits of another network and unrelated text", () => {
    expect(() => readCredential(JSON.stringify(permit), "other")).toThrow("different");
    expect(() => readCredential("hello")).toThrow("isn't a LOTUS");
    expect(() => readCredential('{"a":1}')).toThrow("isn't a LOTUS");
  });
});

describe("verifyReceipt", () => {
  let receipt: SignedReceipt;
  let feed: PublicFeed;

  beforeAll(async () => {
    const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
      "sign",
      "verify",
    ]);
    const content = {
      v: 2 as const,
      type: "receipt" as const,
      network: "lotus-local",
      id: "receipt-1",
      lotId: "lot-1",
      orgId: "org-1",
      pharmacy: "Northside Pharmacy",
      region: 1,
      quantity: "30",
      commitment: "123",
      at: 1000,
    };
    const signature = await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      pair.privateKey,
      new TextEncoder().encode(canonical(content)),
    );
    receipt = { ...content, signature: bytesToBase64(new Uint8Array(signature)) };
    feed = {
      lots: [],
      recalls: [],
      leaves: [],
      pending: [],
      roots: [],
      network: "lotus-local",
      checkedAt: 0,
      anonymityFloor: 5,
      receiptKey: await crypto.subtle.exportKey("jwk", pair.publicKey),
    };
  });

  it("accepts an untouched receipt", async () => {
    await expect(verifyReceipt(receipt, feed)).resolves.toBeUndefined();
  });

  it.each([
    ["quantity", { quantity: "300" }],
    ["lot", { lotId: "lot-2" }],
    ["commitment", { commitment: "124" }],
  ])("rejects a receipt with a changed %s", async (_field, change) => {
    await expect(verifyReceipt({ ...receipt, ...change }, feed)).rejects.toThrow("signature check");
  });

  it("rejects a garbled signature, an unsigned receipt and another network", async () => {
    await expect(verifyReceipt({ ...receipt, signature: "%%%" }, feed)).rejects.toThrow(
      "signature check",
    );
    await expect(verifyReceipt({ ...receipt, signature: "" }, feed)).rejects.toThrow("unsigned");
    await expect(verifyReceipt({ ...receipt, network: "other" }, feed)).rejects.toThrow("network");
  });

  it("leaves the pharmacy out of what the vault keeps", () => {
    expect(JSON.stringify(keptReceipt(receipt))).not.toContain("Northside");
    expect(keptReceipt(receipt)).not.toHaveProperty("orgId");
  });
});

describe("guardian handovers", () => {
  const arrangement: GuardianArrangement = {
    id: "set-1",
    createdAt: 1000,
    guardians: [
      { name: "आशा", share: `0x${"01".repeat(33)}`, handedOver: false },
      { name: "Ravi", share: `0x${"02".repeat(33)}`, handedOver: false },
      { name: "Meera", share: null, handedOver: false },
    ],
  };
  const first = handoverFor(arrangement, 0);

  it("round-trips through JSON and a link, with non-Latin names", () => {
    expect(parseHandover(JSON.stringify(first))).toEqual(first);
    const link = handoverLink(first, "https://lotus.example");
    expect(link).toMatch(/^https:\/\/lotus\.example\/guardian\/accept#share=/);
    expect(parseHandover(link)).toEqual(first);
  });

  it("can't hand over a share the device no longer has", () => {
    expect(() => handoverFor(arrangement, 2)).toThrow("no longer");
  });

  it("rejects anything that isn't a share", () => {
    expect(() => parseHandover("not a share")).toThrow("isn't a LOTUS guardian share");
    expect(() => parseHandover("https://x/#share=!!!")).toThrow("isn't a LOTUS guardian share");
    expect(() => parseHandover(JSON.stringify({ type: "receipt" }))).toThrow();
  });

  it("spots identical shares and shares of different arrangements", () => {
    const second: GuardianHandover = handoverFor(arrangement, 1);
    expect(() => checkSharePair(first, first)).toThrow("same");
    expect(() => checkSharePair(first, { ...second, set: "set-2" })).toThrow("different");
    expect(() => checkSharePair(first, second)).not.toThrow();
  });
});
