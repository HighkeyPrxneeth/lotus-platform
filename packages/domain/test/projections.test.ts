/**
 * The read models: what each staff role sees in its snapshot, what the public feed releases, and
 * small-cell suppression in the regional release.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { commitmentAt, newPatientSecret } from "@lotus/zk";
import {
  projectPublicFeed,
  projectSnapshot,
  publicFeed,
  PUBLIC_FEED_PREFIXES,
  regionalRelease,
  snapshot,
  snapshotPrefixes,
  type ActorIdentity,
  type Lot,
} from "../src/index.ts";
import { NETWORK, OPERATOR, RELAY, stockedPharmacy, World } from "./support/world.ts";

const CHECKED_AT = 1_800_000_500;

/** A ledger with every entity kind, including fields a projection must never release. */
async function populatedWorld() {
  const world = await World.create();
  const chain = await stockedPharmacy(world);
  const second = await world.member("pharmacy", "Hillside Pharmacy", 3);
  await world.deliver(chain.distributor, second, chain.lot.id, "50");
  const pending = await world.ship(chain.distributor, second, chain.lot.id, "5");
  const rejected = await world.ship(chain.maker, chain.distributor, chain.lot.id, "7");
  await world.resolve(chain.distributor, rejected.id, "reject");
  const issued = await world.issuePermit(chain.prescriber, "40");
  const receipts = [];
  for (let i = 0; i < 6; i++)
    receipts.push(
      await world.dispense(
        chain.pharmacy,
        chain.lot.id,
        issued,
        "2",
        commitmentAt(newPatientSecret(), i),
      ),
    );
  const otherPermit = await world.issuePermit(chain.prescriber, "5");
  receipts.push(await world.dispense(second, chain.lot.id, otherPermit, "1"));
  const auditor = { id: "auditor-1", orgId: null, role: "auditor" as const };
  await world.run(OPERATOR, "registerActor", { id: auditor.id, role: "auditor", name: "Auditor" });
  await world.run(chain.maker.actor, "shrinkage", {
    lotId: chain.lot.id,
    quantity: "1",
    reason: "Dropped",
  });
  await world.seal(chain.lot.id);
  const recall = await world.recall(chain.regulator, chain.lot.id);
  const untouched = await world.registerLot(chain.maker, { lotNumber: "AMX-9" });
  await world.repo.put("report:anonymous-1", {
    id: "anonymous-1",
    lotId: chain.lot.id,
    severity: 2,
    documentId: "encrypted",
    digest: "d".repeat(64),
    at: world.clock,
  });
  await world.repo.put("nullifier:lotus-test:report:42", { id: "anonymous-1" });
  const lot = (await world.entity<Lot>(`lot:${chain.lot.id}`))!;
  await world.repo.put(`lot:${lot.id}`, { ...lot, unexpectedPrivateField: "never published" });
  return {
    world,
    ...chain,
    second,
    pending,
    issued,
    otherPermit,
    receipts,
    recall,
    untouched,
    auditor,
  };
}

test("snapshot(repo) equals projectSnapshot(entities) for every role", async () => {
  const state = await populatedWorld();
  const viewers: ActorIdentity[] = [
    OPERATOR,
    state.auditor,
    state.maker.actor,
    state.distributor.actor,
    state.pharmacy.actor,
    state.second.actor,
    state.prescriber.actor,
    state.regulator.actor,
    RELAY,
  ];
  for (const viewer of viewers) {
    state.world.repo.listed.length = 0;
    const scoped = await snapshot(state.world.repo, viewer);
    const loaded = projectSnapshot(state.world.repo.keyedEntities(), viewer);
    assert.deepEqual(scoped, loaded, `${viewer.role} ${viewer.id}`);
    assert.deepEqual(
      [...state.world.repo.listed].sort(),
      [...snapshotPrefixes(viewer)].sort(),
      `${viewer.role} lists only its prefixes`,
    );
  }
});

test("losses and documents reach their organization and oversight roles only", async () => {
  const state = await populatedWorld();
  const shop = state.pharmacy.organization.id;
  const document = (id: string, ownerOrgId: string | null) =>
    state.world.repo.put(`document:${id}`, { id, ownerOrgId, name: id, digest: "ab" });
  await document("own", shop);
  await document("other", "elsewhere");
  await document("anonymous", null);
  const ids = async (actor: ActorIdentity) =>
    (await snapshot(state.world.repo, actor)).documents.map(({ id }) => id).sort();

  assert.deepEqual(await ids(state.pharmacy.actor), ["own"]);
  assert.deepEqual(await ids(state.regulator.actor), ["other", "own"]);
  assert.deepEqual(await ids(state.auditor), ["other", "own"]);

  const { adjustments } = await snapshot(state.world.repo, state.pharmacy.actor);
  assert.deepEqual(adjustments, [], "the manufacturer's loss stays with the manufacturer");
  assert.equal((await snapshot(state.world.repo, state.auditor)).adjustments.length, 1);
});

test("snapshots are scoped to the viewer's role and organization", async () => {
  const state = await populatedWorld();
  const view = (actor: ActorIdentity) => snapshot(state.world.repo, actor);

  const pharmacy = await view(state.pharmacy.actor);
  assert.ok(pharmacy.stocks.every((s) => s.orgId === state.pharmacy.organization.id));
  assert.equal(pharmacy.receipts.length, 6);
  assert.deepEqual(
    pharmacy.permits.map((p) => p.id),
    [state.issued.permit.id],
  );
  assert.deepEqual([pharmacy.reports, pharmacy.regions, pharmacy.actors], [[], [], []]);

  const prescriber = await view(state.prescriber.actor);
  assert.equal(prescriber.permits.length, 2);
  assert.deepEqual([prescriber.receipts, prescriber.stocks], [[], []]);

  const regulator = await view(state.regulator.actor);
  assert.equal(regulator.reports.length, 1);
  assert.deepEqual(regulator.regions, [
    {
      recallId: state.recall.id,
      cells: [
        { region: 2, records: null, suppressed: true },
        { region: 3, records: null, suppressed: true },
      ],
    },
  ]);
  assert.deepEqual(regulator.permits, []);

  const operator = await view(OPERATOR);
  assert.ok(operator.actors.length > 0);
  assert.ok(operator.actors.every((a) => a.role !== "relay"));
  assert.equal(operator.stocks.length, (await view(state.auditor)).stocks.length);

  const lot = operator.lots.find((l) => l.id === state.lot.id)!;
  assert.equal(lot.manufacturer, "Acme Pharma");
  assert.equal(lot.quantity, "1000", "staff keep detailed lot state");
  for (const prefix of ["command:", "used:", "nullifier:", "tree:", "root:", "leaf:"])
    assert.ok(!snapshotPrefixes(OPERATOR).includes(prefix as never), prefix);
});

test("publicFeed(repo) equals projectPublicFeed(entities) and lists only public prefixes", async () => {
  const { world } = await populatedWorld();
  world.repo.listed.length = 0;
  const options = { network: NETWORK, checkedAt: CHECKED_AT, anonymityFloor: 5 };
  const scoped = await publicFeed(world.repo, options);
  assert.deepEqual([...world.repo.listed].sort(), [...PUBLIC_FEED_PREFIXES].sort());
  assert.deepEqual(scoped, projectPublicFeed(world.repo.plainEntities(), options));
  assert.deepEqual(scoped, projectPublicFeed(world.repo.keyedEntities(), options));
});

test("the public feed releases only allow-listed fields", async () => {
  const state = await populatedWorld();
  const feed = await publicFeed(state.world.repo, {
    network: NETWORK,
    checkedAt: CHECKED_AT,
    anonymityFloor: 5,
  });
  const allowed = {
    lot: [
      "id",
      "name",
      "code",
      "namespace",
      "lotNumber",
      "expiry",
      "documentId",
      "registeredAt",
      "recallId",
      "manufacturer",
    ],
    recall: ["id", "lotId", "classification", "reason", "instructions", "documentId", "issuedAt"],
    leaf: ["lotId", "commitment", "leafIndex", "segment"],
  };
  const within = (record: object, fields: string[]) =>
    assert.deepEqual(
      Object.keys(record).filter((key) => !fields.includes(key)),
      [],
    );

  assert.deepEqual(Object.keys(feed).sort(), [
    "anonymityFloor",
    "checkedAt",
    "leaves",
    "lots",
    "network",
    "pending",
    "recalls",
    "roots",
  ]);
  assert.equal(feed.lots.length, 2);
  feed.lots.forEach((lot) => within(lot, allowed.lot));
  feed.recalls.forEach((recall) => within(recall, allowed.recall));
  assert.equal(feed.leaves.length, state.receipts.length);
  feed.leaves.forEach((leaf) => within(leaf, allowed.leaf));
  feed.roots.forEach((root) => assert.deepEqual(Object.keys(root), ["key"]));
  assert.equal(feed.lots.find((l) => l.id === state.untouched.id)?.recallId, undefined);
  assert.equal(feed.lots.find((l) => l.id === state.lot.id)?.manufacturer, "Acme Pharma");

  const published = JSON.stringify(feed);
  const secrets = [
    "never published",
    state.maker.organization.id,
    state.pharmacy.organization.id,
    state.second.organization.id,
    state.regulator.organization.id,
    state.issued.permit.id,
    state.issued.permit.holderCommit,
    state.otherPermit.permit.id,
    state.pending.id,
    ...state.receipts.map((receipt) => receipt.id),
    "anonymous-1",
    "Lakeside Pharmacy",
    "dispensedUnits",
    "dispenseRecords",
    "reportCount",
    "severitySum",
    "safetySignal",
    "currentSegment",
    "cutoffRecords",
    "acks",
  ];
  for (const secret of secrets) assert.ok(!published.includes(secret), `feed leaks ${secret}`);
});

test("regional release suppresses small cells and their complement", () => {
  const receipts = (region: number, count: number) =>
    Array.from({ length: count }, () => ({ lotId: "lot", region }));
  const recalls = [{ id: "recall", lotId: "lot" }];
  assert.deepEqual(
    regionalRelease([...receipts(1, 9), ...receipts(2, 6), ...receipts(3, 2)], recalls),
    [
      {
        recallId: "recall",
        cells: [
          { region: 1, records: 9, suppressed: false },
          { region: 2, records: null, suppressed: true },
          { region: 3, records: null, suppressed: true },
        ],
      },
    ],
  );
  assert.deepEqual(regionalRelease([...receipts(1, 5), ...receipts(2, 7)], recalls)[0]?.cells, [
    { region: 1, records: 5, suppressed: false },
    { region: 2, records: 7, suppressed: false },
  ]);
  assert.deepEqual(regionalRelease(receipts(4, 1), recalls)[0]?.cells, [
    { region: 4, records: null, suppressed: true },
  ]);
  assert.deepEqual(regionalRelease([{ lotId: "other", region: 1 }], recalls)[0]?.cells, []);
});
