// Tests for the guardian's on-device vault. fake-indexeddb stands in for the browser database.
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import type { GuardianHandover } from "./credentials";
import { acceptShare, hasHeldShare, openHeldShare, removeHeldShare } from "./guardian-vault";

const handover: GuardianHandover = {
  v: 2,
  type: "guardian",
  share: `0x${"01".repeat(33)}`,
  name: "Asha",
  set: "set-1",
  at: 1000,
};

describe("guardian vault", () => {
  it("encrypts a share and opens it only with the guardian's passphrase", async () => {
    expect(await hasHeldShare()).toBe(false);
    await acceptShare(handover, "guardian passphrase");
    expect(await hasHeldShare()).toBe(true);
    await expect(openHeldShare("wrong passphrase!")).rejects.toThrow("doesn't open");
    expect((await openHeldShare("guardian passphrase")).handover).toEqual(handover);
  });

  it("replaces the held share and can remove it", async () => {
    await acceptShare({ ...handover, share: "0x02" }, "another passphrase");
    expect((await openHeldShare("another passphrase")).handover.share).toBe("0x02");
    await removeHeldShare();
    expect(await hasHeldShare()).toBe(false);
  });

  it("requires a long enough passphrase", async () => {
    await expect(acceptShare(handover, "short")).rejects.toThrow("12 characters");
  });
});
