// End-to-end checks against a running network (`npm run network:up`); skipped when it is down.
// Business scenarios run on the lotus-smoke channel, so the operational ledger stays empty for
// the API's first-run setup. Only read-only queries touch lotus-operations.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { after, before, describe, it } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import type { Contract } from "@hyperledger/fabric-gateway";
import * as snarkjs from "snarkjs";
import { signal, topic } from "@lotus/domain/crypto";
import {
  commitmentAt,
  LotMerkleTree,
  newPatientSecret,
  newPermit,
  proveMembership,
} from "@lotus/zk";
import { artifacts } from "@lotus/zk/artifacts";
import type { GatewayConfig, GatewayIdentity } from "../lib/identities.ts";
import { identityId } from "../lib/identities.ts";
import { IPFS_API, SMOKE_CHANNEL } from "../lib/settings.ts";
import {
  commandDigest,
  decode,
  domainError,
  fireflyKey,
  fireflyMethod,
  fireflyRequest,
  Gateways,
  readConfigs,
  skipReason,
  type ActorRef,
  type FireFlyConfig,
} from "./support.ts";

const skip = await skipReason();
if (skip) console.log(`# Skipping Fabric network tests: ${skip}`);

const DAY = 86_400;
const now = () => Math.floor(Date.now() / 1000);

/** Smoke-channel staff, each bound to a fixed pool certificate (Org1 care roles, Org2 supply). */
const STAFF = [
  { role: "manufacturer", certificate: "User1@org2.example.com" },
  { role: "distributor", certificate: "User2@org2.example.com" },
  { role: "pharmacy", certificate: "User2@org1.example.com" },
  { role: "prescriber", certificate: "User3@org1.example.com" },
  { role: "regulator", certificate: "User4@org1.example.com" },
] as const;
type Role = (typeof STAFF)[number]["role"];

describe("LOTUS Fabric network", { skip }, () => {
  let config: GatewayConfig;
  let firefly: FireFlyConfig;
  const gateways = new Gateways();
  const staff = {} as Record<
    Role,
    { actor: ActorRef; identity: GatewayIdentity; contract: Contract }
  >;
  let operator: ActorRef;
  let operatorSmoke: Contract;

  /** Submits Execute; permit secrets travel as transient data exactly as apps/api sends them. */
  async function run(contract: Contract, command: string, payload: Record<string, unknown>) {
    const { permitSecret, ...publicPayload } = payload;
    const credentials = permitSecret ? { credential: permitSecret } : {};
    return decode(
      await contract.submit("Execute", {
        arguments: [randomUUID(), command, JSON.stringify(publicPayload)],
        transientData: { credentials: JSON.stringify(credentials) },
      }),
    );
  }

  before(async () => {
    ({ gateway: config, firefly } = readConfigs());
    operator = config.publicReader;
    operatorSmoke = gateways.contract(
      config.identities[operator.id]!,
      SMOKE_CHANNEL,
      config.chaincode,
    );
    const existing: ActorRef[] = decode(await operatorSmoke.evaluateTransaction("Snapshot")).actors;
    for (const { role, certificate } of STAFF) {
      const identity = config.identityPool.find((i) => i.certificate.includes(`/${certificate}/`))!;
      let actor = existing.find((a) => a.id === `smoke-${role}`);
      if (!actor) {
        const { organization } = await run(operatorSmoke, "createOrganization", {
          name: `Smoke test ${role}`,
          type: role,
          region: 1,
          facility: "Smoke test facility",
        });
        actor = { id: `smoke-${role}`, role, orgId: organization.id };
        await run(operatorSmoke, "registerActor", { ...actor, name: `Smoke ${role}` });
        await operatorSmoke.submitTransaction(
          "EnrollIdentity",
          identity.mspId,
          identityId(identity.certificate),
          actor.id,
        );
      }
      staff[role] = {
        actor,
        identity,
        contract: gateways.contract(identity, SMOKE_CHANNEL, config.chaincode),
      };
    }
  });

  after(async () => {
    gateways.close();
    // snarkjs keeps a worker-backed curve alive; release it so the process can exit.
    await (globalThis as { curve_bn128?: { terminate(): Promise<void> } }).curve_bn128?.terminate();
  });

  it("writes connection files in the shape apps/api consumes", () => {
    assert.equal(firefly.channel, config.channel);
    assert.equal(firefly.chaincode, config.chaincode);
    assert.deepEqual(firefly.namespaceByMsp, { Org1MSP: "lotus-org1", Org2MSP: "lotus-org2" });
    assert.deepEqual(operator, { id: operator.id, role: "operator", orgId: null });
    const fields = ["certificate", "endpoint", "mspId", "peerHost", "privateKey", "tlsCertificate"];
    for (const identity of [...Object.values(config.identities), ...config.identityPool]) {
      assert.deepEqual(Object.keys(identity).sort(), fields);
      for (const file of [identity.certificate, identity.privateKey, identity.tlsCertificate])
        assert.ok(existsSync(file), file);
    }
    assert.match(config.identities[operator.id]!.certificate, /Admin@org1/);
    assert.match(config.identities["anonymous-relay"]!.certificate, /User1@org1/);
    assert.equal(config.identityPool.filter((i) => i.mspId === "Org1MSP").length, 15);
    assert.equal(config.identityPool.filter((i) => i.mspId === "Org2MSP").length, 16);
  });

  it("serves the operational channel to the operator and the enrolled relay", async () => {
    const admin = gateways.contract(
      config.identities[operator.id]!,
      config.channel,
      config.chaincode,
    );
    const relay = gateways.contract(
      config.identities["anonymous-relay"]!,
      config.channel,
      config.chaincode,
    );
    assert.equal(decode(await admin.evaluateTransaction("PublicFeed")).network, config.network);
    assert.equal(decode(await relay.evaluateTransaction("PublicFeed")).network, config.network);
  });

  it("runs custody, permits, dispense, recall and an anonymous proof through the Fabric Gateway", async () => {
    const { manufacturer, distributor, pharmacy, prescriber, regulator } = staff;
    const { lot } = await run(manufacturer.contract, "registerLot", {
      name: "Smoke test medicine",
      code: "SMOKE-1",
      lotNumber: randomUUID(),
      quantity: "100",
      expiry: now() + DAY,
    });
    const outbound = await run(manufacturer.contract, "ship", {
      lotId: lot.id,
      toOrgId: distributor.actor.orgId,
      quantity: "80",
    });
    await run(distributor.contract, "receive", {
      shipmentId: outbound.shipment.id,
      action: "accept",
    });
    const delivery = await run(distributor.contract, "ship", {
      lotId: lot.id,
      toOrgId: pharmacy.actor.orgId,
      quantity: "60",
    });
    await run(pharmacy.contract, "receive", { shipmentId: delivery.shipment.id, action: "accept" });

    const credential = newPermit();
    const { permit } = await run(prescriber.contract, "issuePermit", {
      code: lot.code,
      quantity: "30",
      expiry: now() + 3600,
      holderCommit: credential.holderCommit,
    });
    const patient = newPatientSecret();
    await run(pharmacy.contract, "dispense", {
      lotId: lot.id,
      permitId: permit.id,
      permitSecret: credential.permitSecret,
      quantity: "20",
      commitment: commitmentAt(patient, 0).toString(),
    });
    const view = decode(await pharmacy.contract.evaluateTransaction("Snapshot"));
    assert.equal(view.stocks.find((s: { lotId: string }) => s.lotId === lot.id).available, "40");
    assert.equal(view.permits.find((p: { id: string }) => p.id === permit.id).balance, "10");

    const relay = gateways.contract(
      config.identities["anonymous-relay"]!,
      SMOKE_CHANNEL,
      config.chaincode,
    );
    const fillAsStranger = () =>
      run(pharmacy.contract, "dispense", {
        lotId: lot.id,
        permitId: permit.id,
        permitSecret: credential.permitSecret,
        quantity: "1",
        commitment: commitmentAt(newPatientSecret(), 0).toString(),
      });
    const seal = async () => {
      const pending = decode(await operatorSmoke.evaluateTransaction("PendingFills"));
      const commitments = pending
        .filter((leaf: { lotId: string }) => leaf.lotId === lot.id)
        .map((leaf: { commitment: string }) => leaf.commitment);
      await run(relay, "seal", { lotId: lot.id, commitments });
      const { leaves } = decode(await operatorSmoke.evaluateTransaction("PublicFeed"));
      return (leaves as { lotId: string; commitment: string; leafIndex: number }[])
        .filter((leaf) => leaf.lotId === lot.id)
        .sort((a, b) => a.leafIndex - b.leafIndex)
        .map((leaf) => leaf.commitment);
    };

    for (let fill = 0; fill < 3; fill++) await fillAsStranger();
    const small = await seal();
    assert.equal(small.length, 4);
    await assert.rejects(
      run(relay, "report", {
        lotId: lot.id,
        segment: 0,
        root: new LotMerkleTree(small).root.toString(),
        severity: 2,
        nullifierHash: "7",
        reportDigest: "a".repeat(64),
        documentId: "floor-check",
        proof: {},
      }),
      domainError("ANONYMITY_FLOOR"),
    );
    await fillAsStranger();

    const { recall } = await run(regulator.contract, "recall", {
      lotId: lot.id,
      classification: 2,
      reason: "Smoke test",
      instructions: "Consult the pharmacy notice.",
    });
    await assert.rejects(
      run(pharmacy.contract, "dispense", {
        lotId: lot.id,
        permitId: permit.id,
        permitSecret: credential.permitSecret,
        quantity: "1",
        commitment: commitmentAt(patient, 1).toString(),
      }),
      domainError("LOT_RECALLED"),
    );

    // The last fill is sealed after the recall, which must not stop it responding.
    const leaves = await seal();
    assert.equal(leaves.length, 5);
    const feed = decode(await operatorSmoke.evaluateTransaction("PublicFeed"));
    assert.equal(feed.anonymityFloor, 5);
    const proved = await proveMembership({
      snarkjs,
      wasm: artifacts.wasm,
      zkey: artifacts.zkey,
      secret: patient,
      index: 0,
      leaves,
      leafIndex: leaves.indexOf(commitmentAt(patient, 0).toString()),
      externalNullifier: topic(feed.network, "ack", recall.id),
      signalHash: signal("ack", 2),
    });
    const acknowledgement = {
      recallId: recall.id,
      lotId: lot.id,
      action: 2,
      segment: 0,
      root: proved.root.toString(),
      nullifierHash: proved.nullifierHash.toString(),
      proof: proved.proof,
    };
    await run(relay, "acknowledge", acknowledgement);
    await assert.rejects(
      run(relay, "acknowledge", acknowledgement),
      domainError("ALREADY_SUBMITTED"),
    );
    const regulatorView = decode(await regulator.contract.evaluateTransaction("Snapshot"));
    assert.equal(regulatorView.recalls.find((r: { id: string }) => r.id === recall.id).acks, 1);
  });

  it("commits through FireFly with Org2 signing and delivers LotusCommitted", async () => {
    const { actor, identity } = staff.manufacturer;
    const ns = firefly.namespaceByMsp[identity.mspId]!;
    const location = { channel: firefly.smoke.channel, chaincode: firefly.chaincode };
    const requestId = randomUUID();
    const payload = {
      name: "FireFly smoke lot",
      code: "SMOKE-2",
      lotNumber: requestId,
      quantity: "10",
      expiry: now() + DAY,
    };
    const operation = await fireflyRequest(firefly, ns, "/contracts/invoke?confirm=true", {
      key: fireflyKey(identity),
      location,
      method: fireflyMethod("Execute", ["requestId", "command", "publicJson"]),
      input: { requestId, command: "registerLot", publicJson: JSON.stringify(payload) },
      idempotencyKey: requestId,
    });
    assert.equal(operation.status, "Succeeded");

    const committed = await fireflyRequest(firefly, ns, "/contracts/query", {
      key: fireflyKey(identity),
      location,
      method: fireflyMethod("CommandResult", ["requestId", "expectedDigest"]),
      input: { requestId, expectedDigest: commandDigest(actor, "registerLot", payload) },
    });
    assert.equal(committed.found, true);
    assert.equal(committed.result.lot.lotNumber, requestId);

    let delivered = false;
    for (let attempt = 0; attempt < 30 && !delivered; attempt++) {
      const events: { output: { requestId: string } }[] = await fireflyRequest(
        firefly,
        ns,
        "/blockchainevents?name=LotusCommitted&limit=50&sort=-timestamp",
      );
      delivered = events.some((e) => e.output.requestId === requestId);
      if (!delivered) await delay(1000);
    }
    assert.ok(delivered, `the ${firefly.smoke.listener} listener delivered LotusCommitted`);
  });

  it("answers the registered FireFly API on the operational channel", async () => {
    const identity = config.identities[operator.id]!;
    const feed = await fireflyRequest(
      firefly,
      firefly.namespaceByMsp.Org1MSP!,
      "/apis/lotus/query/PublicFeed",
      {
        key: fireflyKey(identity),
        input: {},
      },
    );
    assert.equal(feed.network, config.network);
  });

  it("serves a private IPFS node on loopback", async () => {
    const id = (await (await fetch(`${IPFS_API}/api/v0/id`, { method: "POST" })).json()) as {
      AgentVersion: string;
    };
    assert.match(id.AgentVersion, /^kubo\//);
    const content = `lotus smoke ${randomUUID()}`;
    const form = new FormData();
    form.append("file", new Blob([content]));
    const added = (await (
      await fetch(`${IPFS_API}/api/v0/add?pin=false`, { method: "POST", body: form })
    ).json()) as { Hash: string };
    const read = await fetch(`${IPFS_API}/api/v0/cat?arg=${added.Hash}`, { method: "POST" });
    assert.equal(await read.text(), content);
    const peers = (await (
      await fetch(`${IPFS_API}/api/v0/swarm/peers`, { method: "POST" })
    ).json()) as { Peers: unknown[] | null };
    assert.ok(!peers.Peers?.length, "the node has no swarm peers");
  });
});
