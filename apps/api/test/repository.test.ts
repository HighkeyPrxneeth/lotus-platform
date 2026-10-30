import assert from "node:assert/strict";
import { test } from "node:test";
import { prefixUpperBound, SqliteRepository } from "../src/ledger/repository.ts";
import { openDatabase } from "../src/storage/database.ts";

test("list(prefix) returns exactly the keys with that prefix", async (t) => {
  const db = openDatabase(":memory:");
  t.after(() => db.close());
  const repo = new SqliteRepository(db);
  for (const key of [
    "lot:a",
    "lot:b",
    "lot;",
    "lots:x",
    "lo",
    "leaf:lot:1",
    "org:1",
    "lot:\u{10ffff}",
    "lot:é",
  ])
    await repo.put(key, { key });
  assert.deepEqual(
    Object.keys(await repo.list("lot:")).sort(),
    ["lot:a", "lot:b", "lot:é", "lot:\u{10ffff}"].sort(),
  );
  assert.deepEqual(await repo.list("org:"), { "org:1": { key: "org:1" } });
  assert.deepEqual(await repo.list("missing:"), {});
  assert.equal(Object.keys(await repo.list("")).length, 9);
  assert.deepEqual(await repo.get("lot:a"), { key: "lot:a" });
  assert.equal(await repo.get("lot:zzz"), null);
});

test("prefix upper bounds follow code point order", () => {
  assert.equal(prefixUpperBound("lot:"), "lot;");
  assert.equal(prefixUpperBound(""), null);
  assert.equal(prefixUpperBound("a\u{10ffff}"), "b");
  assert.equal(prefixUpperBound("\u{10ffff}"), null);
  assert.equal(prefixUpperBound("퟿"), "");
});
