/**
 * Integration tests against the running Fabric network (and FireFly, when configured):
 * first-run setup, staff commits, safe retries, and commands that collide on one lot.
 * Each test is skipped with a reason when the network is not running.
 */
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { canonical } from "@lotus/domain/crypto";
import { hexlify, keccak256 } from "ethers";
import { hashPassword } from "../../src/http/validation.ts";
import type { FabricLedger } from "../../src/ledger/fabric.ts";
import { client, inOneDay, startService, type Running } from "../support/harness.ts";
import {
  fabricConfigPath,
  fabricUnavailable,
  fireflyConfigPath,
  fireflyUnavailable,
} from "./services.ts";

const fabricSkip = await fabricUnavailable();
const fireflySkip = await fireflyUnavailable();
const PASSWORD = "Fabric-integration-passphrase-2026";

/**
 * Adds an operator account directly to the test's staff database, using the identity the
 * network was bootstrapped with, and signs it in.
 */
async function signedInOperator(running: Running) {
  const ledger = running.service.ledger as FabricLedger;
  const reader = ledger.config.publicReader;
  running.service.db
    .prepare("INSERT INTO users(id,email,name,role,orgId,password) VALUES(?,?,?,?,?,?)")
    .run(
      reader.id,
      "operator@example.test",
      "Integration operator",
      "operator",
      null,
      hashPassword(PASSWORD),
    );
  const operator = client(running.base);
  assert.equal(
    (await operator.call("/login", { email: "operator@example.test", password: PASSWORD })).status,
    200,
  );
  return { operator, ledger };
}

/** Calls `read` every half second until it returns a value, or gives up after `timeoutMs`. */
async function waitFor<T>(
  read: () => Promise<T | undefined>,
  timeoutMs = 20_000,
): Promise<T | undefined> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await read();
    if (value !== undefined) return value;
    await delay(500);
  }
  return undefined;
}

// Runs first: setup refuses a ledger that already holds business state.
test(
  "Fabric: first-run setup binds the operator to the bootstrap identity",
  { skip: fabricSkip },
  async (t) => {
    const running = await startService(t, { mode: "fabric", fabricConfigPath, fireflyConfigPath });
    const anonymous = client(running.base);
    assert.equal((await anonymous.call("/session")).setupRequired, true);
    const setup = await anonymous.call("/setup", {
      email: "setup@example.test",
      password: PASSWORD,
      id: "untrusted-user-selected-id",
      role: "regulator",
    });
    if (setup.error?.code === "PROFILE_IN_USE")
      return t.skip("the Fabric profile already holds business state");
    assert.equal(setup.status, 201, JSON.stringify(setup));
    const ledger = running.service.ledger as FabricLedger;
    assert.equal(setup.user.id, ledger.config.publicReader.id);
    assert.equal(setup.user.role, "operator");
    assert.equal(
      (await anonymous.call("/setup", { email: "again@example.test", password: PASSWORD })).status,
      409,
    );
  },
);

test(
  "Fabric: invited staff commit through the web API and appear in ledger activity",
  { skip: fabricSkip },
  async (t) => {
    const running = await startService(t, {
      mode: "fabric",
      fabricConfigPath,
      fireflyConfigPath,
    });
    const { operator } = await signedInOperator(running);
    const created = await operator.command("createOrganization", {
      name: `Integration manufacturer ${randomUUID()}`,
      type: "manufacturer",
      region: 1,
      facility: "Integration facility",
    });
    assert.equal(created.status, 200, JSON.stringify(created));
    const invitation = await operator.call("/invitations", {
      name: "Integration staff",
      email: `${randomUUID()}@example.test`,
      role: "manufacturer",
      orgId: created.result.organization.id,
    });
    const staff = client(running.base);
    assert.equal(
      (await staff.call("/join", { token: invitation.url.split("=")[1], password: PASSWORD }))
        .status,
      201,
    );
    const registered = await staff.command("registerLot", {
      name: "Integration medicine",
      namespace: "NDC",
      code: "FABRIC-INT",
      lotNumber: randomUUID(),
      quantity: "500",
      expiry: inOneDay(),
    });
    assert.equal(registered.status, 200, JSON.stringify(registered));
    assert.equal(registered.ledger, "fabric");
    const workspace = await staff.call("/workspace");
    assert.equal(
      workspace.stocks.find((stock: { lotId: string }) => stock.lotId === registered.result.lot.id)
        .available,
      "500",
    );

    const status = await client(running.base).call("/ledger/status");
    assert.equal(status.mode, "fabric");
    assert.ok(status.height > 0);
    assert.ok(status.peers.some((peer: { status: string }) => peer.status === "up"));
    const seen = await waitFor(async () => {
      const { items } = await client(running.base).call("/ledger/activity?limit=100");
      return items.find(
        (item: { command: string; actorRole: string }) =>
          item.command === "registerLot" && item.actorRole === "manufacturer",
      );
    });
    assert.ok(seen, "the committed lot appears in ledger activity");
    assert.ok(seen.block > 0);
  },
);

test(
  "FireFly: retries are idempotent and bound to their content",
  { skip: fireflySkip },
  async (t) => {
    const running = await startService(t, { mode: "fabric", fabricConfigPath, fireflyConfigPath });
    const { operator, ledger } = await signedInOperator(running);
    assert.equal((await operator.call("/integrations")).firefly.connected, true);
    const requestId = randomUUID();
    const payload = {
      name: `FireFly org ${randomUUID()}`,
      type: "pharmacy",
      region: 1,
      facility: "Retry",
    };
    const first = await operator.command("createOrganization", payload, requestId);
    assert.equal(first.status, 200, JSON.stringify(first));
    const retry = await operator.command("createOrganization", payload, requestId);
    assert.equal(retry.result.organization.id, first.result.organization.id);
    const changed = await operator.command(
      "createOrganization",
      { ...payload, region: 2 },
      requestId,
    );
    assert.equal(changed.error?.code, "IDEMPOTENCY_CONFLICT");

    // The chaincode finds the stored result only with the digest of the original content.
    const reader = ledger.config.publicReader;
    const digest = createHash("sha256")
      .update(
        canonical({
          actor: { id: reader.id, orgId: reader.orgId, role: reader.role },
          command: "createOrganization",
          payload,
        }),
      )
      .digest("hex");
    assert.equal(
      (await ledger.firefly!.query(reader, "CommandResult", { requestId, expectedDigest: digest }))
        .found,
      true,
    );
  },
);

test(
  "Fabric: commands that collide on a lot are resubmitted until they all commit",
  { skip: fireflySkip },
  async (t) => {
    const running = await startService(t, { mode: "fabric", fabricConfigPath, fireflyConfigPath });
    const { operator } = await signedInOperator(running);
    /** Creates an organization of this type and a signed-in staff member for it. */
    const join = async (type: string) => {
      const created = await operator.command("createOrganization", {
        name: `Collision ${type} ${randomUUID()}`,
        type,
        region: 1,
        facility: "Collision",
      });
      const orgId: string = created.result.organization.id;
      const invitation = await operator.call("/invitations", {
        name: `Collision ${type}`,
        email: `${randomUUID()}@example.test`,
        role: type,
        orgId,
      });
      const staff = client(running.base);
      await staff.call("/join", { token: invitation.url.split("=")[1], password: PASSWORD });
      return { staff, orgId };
    };
    const [maker, pharmacy, clinic] = [
      await join("manufacturer"),
      await join("pharmacy"),
      await join("prescriber"),
    ];
    const code = `COLLIDE-${randomUUID().slice(0, 8)}`;
    const registered = await maker.staff.command("registerLot", {
      name: "Collision medicine",
      namespace: "NDC",
      code,
      lotNumber: randomUUID(),
      quantity: "100",
      expiry: inOneDay(),
    });
    const lotId: string = registered.result.lot.id;

    // Shipments carry no secrets, so these collide on the lot's stock through FireFly.
    const shipped = await Promise.all(
      Array.from({ length: 4 }, () =>
        maker.staff.command("ship", { lotId, toOrgId: pharmacy.orgId, quantity: "10" }),
      ),
    );
    assert.deepEqual(
      shipped.map((reply) => reply.status),
      [200, 200, 200, 200],
      JSON.stringify(shipped.map((reply) => reply.error)),
    );
    for (const { result } of shipped)
      await pharmacy.staff.command("receive", { shipmentId: result.shipment.id, action: "accept" });

    // Fills carry permit secrets, so these go through the Fabric Gateway, and write no shared key.
    const secrets = Array.from({ length: 4 }, () => hexlify(randomBytes(32)));
    const permits: string[] = [];
    for (const secret of secrets) {
      const issued = await clinic.staff.command("issuePermit", {
        code,
        namespace: "NDC",
        quantity: "5",
        expiry: inOneDay(),
        holderCommit: keccak256(secret),
      });
      permits.push(issued.result.permit.id);
    }
    const filled = await Promise.all(
      permits.map((permitId, index) =>
        pharmacy.staff.command("dispense", {
          lotId,
          permitId,
          permitSecret: secrets[index],
          quantity: "5",
          commitment: BigInt(`0x${randomBytes(30).toString("hex")}`).toString(),
        }),
      ),
    );
    assert.deepEqual(
      filled.map((reply) => reply.status),
      [200, 200, 200, 200],
      JSON.stringify(filled.map((reply) => reply.error)),
    );
    await running.service.sealer.flush();
    const feed = await (running.service.ledger as FabricLedger).pendingFills();
    assert.equal(feed.filter((leaf) => leaf.lotId === lotId).length, 0, "every fill was sealed");
  },
);
