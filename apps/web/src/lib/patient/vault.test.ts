// Tests for the patient vault: passphrase storage, counter code allocation, guardian shares and
// backups. fake-indexeddb stands in for the browser database.
import "fake-indexeddb/auto";
import { commitmentAt, recoverSecret } from "@lotus/zk";
import { canonical, topic } from "@lotus/domain/crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  RESTORE_INDEX_SKIP,
  allocateIndex,
  backupStatus,
  createVault,
  exportBackup,
  hasVault,
  importBackup,
  lockVault,
  markBackedUp,
  newWallet,
  parseBackup,
  reserveCode,
  restoreBackup,
  saveVault,
  unlockVault,
  withGuardians,
  type VaultPermit,
  type Wallet,
} from "./vault";

const PASSPHRASE = "correct horse battery staple";

const permit: VaultPermit = {
  id: "permit-1",
  code: "0002-1433-80",
  namespace: "NDC",
  quantity: "30",
  expiry: 4_000_000_000,
  permitSecret: `0x${"ab".repeat(32)}`,
  holderCommit: `0x${"cd".repeat(32)}`,
  network: "lotus-local",
};

const blockWrites = () =>
  vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => {
    throw new DOMException("Quota exceeded", "QuotaExceededError");
  });

beforeEach(() => lockVault());

describe("vault storage", () => {
  it("round-trips through the passphrase and refuses a wrong one", async () => {
    const wallet = await createVault(PASSPHRASE);
    lockVault();
    await expect(unlockVault("not the right passphrase")).rejects.toThrow("doesn't unlock");
    await expect(saveVault(wallet)).rejects.toThrow("locked");
    expect(await unlockVault(PASSPHRASE)).toEqual(wallet);
  });

  it("rejects short passphrases before touching stored data", async () => {
    await createVault(PASSPHRASE);
    await expect(createVault("too short")).rejects.toThrow("12 characters");
    expect(await hasVault()).toBe(true);
    await expect(unlockVault(PASSPHRASE)).resolves.toBeTruthy();
  });

  it("keeps the existing vault intact if replacing it fails", async () => {
    const wallet = await createVault(PASSPHRASE);
    lockVault();
    const spy = blockWrites();
    await expect(createVault("a different passphrase")).rejects.toThrow();
    spy.mockRestore();
    expect(await unlockVault(PASSPHRASE)).toEqual(wallet);
  });
});

describe("counter code allocation", () => {
  it("saves the index before the code exists", async () => {
    const wallet = await createVault(PASSPHRASE);
    const { wallet: next, code } = await reserveCode(wallet, permit);
    expect(code.commitment).toBe(commitmentAt(wallet.secret, 0).toString());
    expect(next.nextIndex).toBe(1);
    lockVault();
    expect((await unlockVault(PASSPHRASE)).issuedIndices).toEqual([0]);
  });

  it("produces no code when the index can't be saved", async () => {
    const wallet = await createVault(PASSPHRASE);
    const spy = blockWrites();
    await expect(reserveCode(wallet, permit)).rejects.toThrow();
    spy.mockRestore();
    lockVault();
    const stored = await unlockVault(PASSPHRASE);
    expect(stored.nextIndex).toBe(0);
    expect(stored.issuedIndices).toEqual([]);
  });

  it("refuses to allocate on a locked vault", async () => {
    const wallet = await createVault(PASSPHRASE);
    lockVault();
    await expect(allocateIndex(wallet)).rejects.toThrow("locked");
  });

  it("gives every code a fresh commitment and leaves the index out of it", async () => {
    let wallet = await createVault(PASSPHRASE);
    const first = await reserveCode(wallet, permit);
    wallet = first.wallet;
    const second = await reserveCode(wallet, permit);
    expect(second.code.commitment).not.toBe(first.code.commitment);
    expect(Object.keys(second.code).sort()).toEqual([
      "commitment",
      "network",
      "permitId",
      "permitSecret",
      "v",
    ]);
    expect(JSON.stringify(second.code)).not.toContain(wallet.secret);
  });
});

describe("guardians and backup", () => {
  const prepared = async (): Promise<Wallet> => {
    const wallet = await createVault(PASSPHRASE);
    return withGuardians(
      { ...wallet, permits: [permit], issuedIndices: [0, 1], nextIndex: 2, language: "kn" },
      ["Asha", "Ravi", "Meera"],
    );
  };
  const shares = (wallet: Wallet) => wallet.guardians!.guardians.map((g) => g.share!);

  it("recovers the secret from any two of three shares, and not from one", async () => {
    const wallet = await prepared();
    const [a, b, c] = shares(wallet) as [string, string, string];
    for (const pair of [
      [a, b],
      [a, c],
      [b, c],
    ])
      expect((await recoverSecret(pair)).toString()).toBe(wallet.secret);
    await expect(recoverSecret([a])).rejects.toThrow();
  });

  it("round-trips a backup through two shares and a new passphrase", async () => {
    const wallet = await prepared();
    const backup = parseBackup(JSON.stringify(await exportBackup(wallet)));
    lockVault();
    const restored = await restoreBackup(shares(wallet).slice(1), backup, "a brand new passphrase");
    expect(restored.secret).toBe(wallet.secret);
    expect(restored.permits).toEqual([permit]);
    expect(restored.language).toBe("kn");
    expect(restored.guardians?.guardians.map((g) => g.name)).toEqual(["Asha", "Ravi", "Meera"]);
    lockVault();
    expect((await unlockVault("a brand new passphrase")).secret).toBe(wallet.secret);
  });

  it("never carries shares in the backup", async () => {
    const wallet = await prepared();
    const backup = await exportBackup(wallet);
    const restored = await restoreBackup(shares(wallet).slice(0, 2), backup, PASSPHRASE);
    expect(restored.guardians?.guardians.every((g) => g.share === null)).toBe(true);
  });

  it("skips ahead after a restore, so a code shown after the backup is never reissued", async () => {
    const wallet = await prepared();
    const backup = await exportBackup(wallet);
    const restored = await restoreBackup(shares(wallet).slice(0, 2), backup, PASSPHRASE);
    expect(restored.nextIndex).toBe(wallet.nextIndex + RESTORE_INDEX_SKIP);
  });

  it("refuses duplicate shares, foreign shares and damaged backups", async () => {
    const wallet = await prepared();
    const backup = await exportBackup(wallet);
    const [first, second] = shares(wallet) as [string, string];
    await expect(restoreBackup([first, first], backup, PASSPHRASE)).rejects.toThrow(
      "two different",
    );
    const other = await withGuardians(newWallet());
    await expect(restoreBackup(shares(other).slice(0, 2), backup, PASSPHRASE)).rejects.toThrow(
      "don't match",
    );
    const damaged = { ...backup, data: `AAAA${backup.data.slice(4)}` };
    await expect(restoreBackup([first, second], damaged, PASSPHRASE)).rejects.toThrow(
      "don't match",
    );
    expect(() => parseBackup("{}")).toThrow("isn't a LOTUS backup");
  });

  it("makes a replacement arrangement that doesn't combine with the one before", async () => {
    const wallet = await prepared();
    const replaced = await withGuardians(wallet);
    expect(replaced.guardians?.id).not.toBe(wallet.guardians?.id);
    expect(replaced.guardians?.guardians.map((g) => g.name)).toEqual(["Asha", "Ravi", "Meera"]);
    expect((await recoverSecret(shares(replaced).slice(0, 2))).toString()).toBe(wallet.secret);
    const mixed = await recoverSecret([shares(wallet)[0]!, shares(replaced)[1]!]);
    expect(mixed.toString()).not.toBe(wallet.secret);
  });

  it("merges an older backup into the open vault without losing newer records", async () => {
    const wallet = await prepared();
    const backup = await exportBackup(wallet);
    const newer: Wallet = {
      ...wallet,
      nextIndex: 5,
      issuedIndices: [0, 1, 4],
      permits: [{ ...permit, id: "permit-2" }],
    };
    const merged = await importBackup(newer, backup);
    expect(merged.nextIndex).toBe(5);
    expect(merged.issuedIndices).toEqual([0, 1, 4]);
    expect(merged.permits.map((p) => p.id).sort()).toEqual(["permit-1", "permit-2"]);
    await expect(importBackup(newWallet(), backup)).rejects.toThrow("different vault");
  });

  it("reports what the latest backup is missing", async () => {
    const wallet = await prepared();
    expect(backupStatus(wallet).state).toBe("none");
    const marked = markBackedUp(wallet, 1000);
    expect(backupStatus(marked).state).toBe("current");
    const later = { ...marked, permits: [permit, { ...permit, id: "permit-2" }] };
    expect(backupStatus(later)).toEqual({
      state: "behind",
      missing: { permits: 1, receipts: 0, codes: 0 },
    });
  });
});

describe("shared crypto helpers", () => {
  it("uses the shared proof topic and canonical encoding from the domain package", () => {
    expect(topic("net", "ack", "recall-1")).toMatch(/^\d+$/);
    expect(canonical({ b: 1, a: [2, { d: 3, c: 4 }] })).toBe('{"a":[2,{"c":4,"d":3}],"b":1}');
  });
});
