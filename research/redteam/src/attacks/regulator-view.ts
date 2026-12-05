// A6: does anything the regulator or the public is shown identify a patient?
import { nonceAt } from "@lotus/zk";
import { publicFeed, snapshot } from "@lotus/domain";
import { NETWORK, type RecalledLotWorld } from "../ledger.ts";
import type { AttackResult } from "../result.ts";

/** Field names that would mark a per-patient identifier or a value that links signals. */
const IDENTIFYING_FIELD = /patient|secret|nonce|holder|nullifier|address|phone|email|birth/i;

interface Occurrence {
  path: string;
  value: string;
}

/**
 * Every leaf value in a projection with its path, array positions collapsed to `[]`, for example
 * `.publicFeed.leaves[].commitment`. Appends to `into` and returns it.
 */
function flatten(value: unknown, path: string, into: Occurrence[]): Occurrence[] {
  if (Array.isArray(value)) value.forEach((item) => flatten(item, `${path}[]`, into));
  else if (value && typeof value === "object")
    for (const [key, child] of Object.entries(value)) flatten(child, `${path}.${key}`, into);
  else into.push({ path, value: String(value) });
  return into;
}

/**
 * A6 · The regulator reads a patient identifier from what it is shown.
 *
 * Runs after A5 on the same ledger, so it holds dispenses, a recall and accepted anonymous
 * reports. It takes the regulator's workspace snapshot and the public feed exactly as the engine
 * projects them, and checks every field against two tests: no field is named like a patient
 * identifier, and no value equals a secret the simulation knows (patient secrets, dispense
 * nonces, permit secrets, accepted nullifiers). Commitments are expected only in the public
 * leaves, which patients need to build Merkle paths, and never next to a pharmacy or region.
 */
export async function regulatorView(world: RecalledLotWorld): Promise<AttackResult> {
  const { ledger, regulator } = world;
  const views = {
    regulatorSnapshot: await snapshot(ledger.repo, regulator.actor),
    publicFeed: await publicFeed(ledger.repo, {
      network: NETWORK,
      checkedAt: ledger.clock,
      anonymityFloor: 5,
    }),
  };
  const occurrences = flatten(views, "", []);

  const nullifiers = Object.keys(await ledger.repo.list("nullifier:")).map((key) =>
    key.split(":").at(-1)!,
  );
  const secrets = new Set([
    ...world.dispenses.flatMap((dispense) => [
      dispense.secret.toString(),
      nonceAt(dispense.secret, dispense.index).toString(),
      dispense.permitSecret,
    ]),
    ...nullifiers,
  ]);
  const commitments = new Set(await ledger.leaves(world.lot.id));

  const fields = new Set(occurrences.map((occurrence) => occurrence.path));
  const leaks = [
    ...[...fields].filter((path) => IDENTIFYING_FIELD.test(path.split(".").at(-1)!)),
    ...occurrences
      .filter((occurrence) => secrets.has(occurrence.value))
      .map((occurrence) => `${occurrence.path} holds a patient secret`),
  ];
  const commitmentPaths = [
    ...new Set(
      occurrences
        .filter((occurrence) => commitments.has(occurrence.value))
        .map((occurrence) => occurrence.path),
    ),
  ];
  const commitmentsOnlyInLeaves = commitmentPaths.every(
    (path) =>
      path === ".publicFeed.leaves[].commitment" || path === ".publicFeed.pending[].commitment",
  );
  if (!commitmentsOnlyInLeaves)
    leaks.push(`commitments exposed outside the public leaves: ${commitmentPaths.join(", ")}`);

  const regions = views.regulatorSnapshot.regions.flatMap((release) => release.cells);
  return {
    id: "A6",
    name: "Regulator view leaks a patient identifier",
    scenario:
      "The regulator, or anyone reading the public feed, searches what it is shown for a value that identifies a patient or links two of their signals.",
    outcome: leaks.length ? "leak" : "resisted",
    finding: leaks.length
      ? `Found ${leaks.length} leak(s): ${leaks.join("; ")}.`
      : `${fields.size} distinct fields (${occurrences.length} values) inspected; none is a patient identifier, no known secret or nullifier appears, and commitments appear only as public tree leaves.`,
    metrics: {
      distinctFields: fields.size,
      valuesInspected: occurrences.length,
      secretsSearchedFor: secrets.size,
      reportsVisibleToRegulator: views.regulatorSnapshot.reports.length,
      dispenseReceiptsVisibleToRegulator: views.regulatorSnapshot.receipts.length,
      regionCells: regions,
      commitmentPaths,
      leaks,
    },
  };
}
