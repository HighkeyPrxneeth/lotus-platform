// The Fabric contract against an in-memory stand-in for the peer: bootstrap, certificate
// enrollment, command execution, error format and prefix-only range scans.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Context } from "fabric-contract-api";
import { Lotus } from "../src/contract.ts";
import { FabricRepository } from "../src/repository.ts";

const ADMIN_ID =
  "x509::/C=US/ST=California/L=San Francisco/OU=admin/CN=Admin@org1.example.com::/CN=ca";
const USER_ID =
  "x509::/C=US/ST=California/L=San Francisco/OU=client/CN=User1@org1.example.com::/CN=ca";
const TX_SECONDS = 1_800_000_000;

/** In-memory world state with the subset of ChaincodeStub the contract uses. */
class MemoryStub {
  readonly state = new Map<string, Uint8Array>();
  readonly events: { name: string; payload: unknown }[] = [];
  transient = new Map<string, Uint8Array>();

  async getState(key: string) {
    return this.state.get(key) ?? new Uint8Array();
  }
  async putState(key: string, value: Uint8Array) {
    this.state.set(key, value);
  }
  readonly ranges: [string, string][] = [];
  getStateByRange(start: string, end: string) {
    this.ranges.push([start, end]);
    const keys = [...this.state.keys()].filter((key) => key >= start && key < end).sort();
    const state = this.state;
    return (async function* () {
      for (const key of keys) yield { key, value: state.get(key)! };
    })();
  }
  getTxTimestamp() {
    return { seconds: TX_SECONDS, nanos: 0 };
  }
  getTransient() {
    return this.transient;
  }
  setEvent(name: string, payload: Uint8Array) {
    this.events.push({ name, payload: JSON.parse(Buffer.from(payload).toString()) });
  }
}

function context(stub: MemoryStub, mspId: string, id: string) {
  return { stub, clientIdentity: { getMSPID: () => mspId, getID: () => id } } as unknown as Context;
}

async function bootstrapped() {
  const stub = new MemoryStub();
  const contract = new Lotus();
  const admin = context(stub, "Org1MSP", ADMIN_ID);
  await contract.Bootstrap(admin, "lotus-test", "operator-1");
  return { stub, contract, admin };
}

describe("FabricRepository", () => {
  it("lists exactly the keys under a prefix, including high code points", async () => {
    const stub = new MemoryStub();
    const repo = new FabricRepository(stub as never);
    for (const key of ["lo", "lot:", "lot:a", "lot:中", "lot;", "lots:x", "org:a"])
      await repo.put(key, { key });
    const lots = await repo.list<{ key: string }>("lot:");
    assert.deepEqual(Object.keys(lots).sort(), ["lot:", "lot:a", "lot:中"]);
    assert.deepEqual(lots["lot:a"], { key: "lot:a" });
    assert.equal(await repo.get("missing"), null);
    await assert.rejects(repo.list(""), /prefix is required/);
  });
});

describe("Lotus contract", () => {
  it("accepts bootstrap only once and only from the Org1 administrator", async () => {
    const stub = new MemoryStub();
    const contract = new Lotus();
    await assert.rejects(
      contract.Bootstrap(context(stub, "Org1MSP", USER_ID), "n", "op"),
      /designated Org1 administrator/,
    );
    await assert.rejects(
      contract.Bootstrap(context(stub, "Org2MSP", ADMIN_ID), "n", "op"),
      /designated Org1 administrator/,
    );
    const admin = context(stub, "Org1MSP", ADMIN_ID);
    assert.deepEqual(await contract.Bootstrap(admin, "n", "op"), {
      network: "n",
      operatorId: "op",
    });
    await assert.rejects(contract.Bootstrap(admin, "n", "op"), /already bootstrapped/);
  });

  it("executes domain commands with the transaction timestamp and emits LotusCommitted", async () => {
    const { stub, contract, admin } = await bootstrapped();
    const receipt = (await contract.Execute(
      admin,
      "request-0001",
      "createOrganization",
      JSON.stringify({ name: "Acme Pharma", type: "manufacturer", region: 1 }),
    )) as unknown as { committedAt: number; organization: { id: string } };
    assert.equal(receipt.committedAt, TX_SECONDS);
    assert.equal(receipt.organization.id, "request-0001");
    assert.equal(stub.events.length, 1);
    assert.equal(stub.events[0]?.name, "LotusCommitted");
    assert.deepEqual(Object.keys(stub.events[0]?.payload as object).sort(), [
      "command",
      "events",
      "requestId",
    ]);
    const snapshot = (await contract.Snapshot(admin)) as { organizations: { name: string }[] };
    assert.deepEqual(
      snapshot.organizations.map((organization) => organization.name),
      ["Acme Pharma"],
    );
  });

  it("reports domain failures as CODE: message", async () => {
    const { contract, admin } = await bootstrapped();
    await assert.rejects(
      contract.Execute(admin, "request-0002", "noSuchCommand", "{}"),
      /^Error: UNKNOWN_COMMAND\(400\): /,
    );
  });

  it("rejects callers whose certificate is not enrolled, until the operator enrolls it", async () => {
    const { stub, contract, admin } = await bootstrapped();
    const relay = context(stub, "Org1MSP", USER_ID);
    // Refusals carry "CODE(status): message", so the API can answer 403 or 409 as the local
    // ledger does, rather than reporting a server fault.
    await assert.rejects(
      contract.Snapshot(relay),
      /^Error: UNKNOWN_IDENTITY\(403\): .*not enrolled/,
    );
    await assert.rejects(
      contract.EnrollIdentity(relay, "Org1MSP", USER_ID, "anonymous-relay"),
      /not enrolled/,
    );
    await contract.EnrollIdentity(admin, "Org1MSP", USER_ID, "anonymous-relay");
    await assert.rejects(
      contract.EnrollIdentity(admin, "Org1MSP", USER_ID, "anonymous-relay"),
      /^Error: CONFLICT\(409\): Certificate is already assigned/,
    );
    await assert.rejects(
      contract.EnrollIdentity(admin, "Org1MSP", "x509::other", "nobody"),
      /Register the actor/,
    );
    await assert.rejects(
      contract.EnrollIdentity(relay, "Org1MSP", "x509::other", "operator-1"),
      /Operator authority required/,
    );
  });

  it("returns command results only to the issuing actor with the same digest", async () => {
    const { contract, admin } = await bootstrapped();
    assert.deepEqual(await contract.CommandResult(admin, "request-0003", "0".repeat(64)), {
      found: false,
    });
    await contract.Execute(
      admin,
      "request-0003",
      "createOrganization",
      JSON.stringify({ name: "Northwind", type: "distributor" }),
    );
    await assert.rejects(
      contract.CommandResult(admin, "request-0003", "0".repeat(64)),
      /^Error: IDEMPOTENCY_CONFLICT/,
    );
  });

  it("projects snapshots and the public feed from prefix ranges, never a full scan", async () => {
    const { stub, contract, admin } = await bootstrapped();
    await contract.Snapshot(admin);
    await contract.PublicFeed(admin);
    assert.ok(stub.ranges.length > 0);
    for (const [start, end] of stub.ranges) {
      assert.ok(start.endsWith(":"), `range starts at a key prefix, got "${start}"`);
      // The range ends just past the prefix: its last character raised by one (":" becomes ";").
      assert.equal(end, `${start.slice(0, -1)};`);
    }
  });

  it("serves only public objects and the public feed", async () => {
    const { contract, admin } = await bootstrapped();
    await assert.rejects(
      contract.PublicObject(admin, "actor:operator-1"),
      /^Error: FORBIDDEN\(403\): Object is not public/,
    );
    assert.equal(await contract.PublicObject(admin, "lot:missing"), null);
    const feed = (await contract.PublicFeed(admin)) as { network: string; checkedAt: number };
    assert.equal(feed.network, "lotus-test");
    assert.equal(feed.checkedAt, TX_SECONDS * 1000);
  });

  it("exposes exactly the transaction functions clients call", () => {
    const names = Object.getOwnPropertyNames(Lotus.prototype).filter(
      (name) => name !== "constructor",
    );
    assert.deepEqual(names.sort(), [
      "Bootstrap",
      "CommandResult",
      "EnrollIdentity",
      "Execute",
      "PendingFills",
      "PublicFeed",
      "PublicObject",
      "Snapshot",
    ]);
  });
});
