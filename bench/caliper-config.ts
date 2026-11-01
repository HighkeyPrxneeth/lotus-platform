// Writes the Caliper network and benchmark configuration for one run into its results folder.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { GatewayConfig, GatewayIdentity } from "../network/lib/identities.ts";
import { WORKERS, type Rate, type Round } from "./plan.ts";
import type { Fixture, Staff } from "./prepare.ts";

export const WATCHED_CONTAINERS = [
  "lotus-chaincode-1",
  "lotus-peer0-org1-1",
  "lotus-peer0-org2-1",
  "lotus-orderer-1",
];

const writeJson = (path: string, value: unknown) =>
  writeFileSync(path, JSON.stringify(value, null, 2));

function connectionProfile(mspId: string, identity: GatewayIdentity) {
  const { peerHost, endpoint, tlsCertificate } = identity;
  return {
    name: mspId,
    version: "1.0.0",
    organizations: { [mspId]: { mspid: mspId, peers: [peerHost] } },
    peers: {
      [peerHost]: {
        url: `grpcs://${endpoint}`,
        tlsCACerts: { path: tlsCertificate },
        grpcOptions: { "ssl-target-name-override": peerHost },
      },
    },
  };
}

function networkConfig(config: GatewayConfig, staff: readonly Staff[], dir: string) {
  const reader = {
    id: config.publicReader.id,
    identity: config.identities[config.publicReader.id]!,
  };
  const people = [reader, ...staff];
  const organizations = [...new Set(people.map((p) => p.identity.mspId))].map((mspid) => {
    const members = people.filter((p) => p.identity.mspId === mspid);
    const path = join(dir, `${mspid}.json`);
    writeJson(path, connectionProfile(mspid, members[0]!.identity));
    return {
      mspid,
      identities: {
        certificates: members.map(({ id, identity }) => ({
          name: id,
          clientPrivateKey: { path: identity.privateKey },
          clientSignedCert: { path: identity.certificate },
        })),
      },
      connectionProfile: { path, discover: false },
    };
  });
  return {
    name: "lotus-smoke",
    version: "2.0.0",
    caliper: { blockchain: "fabric" },
    channels: [{ channelName: "lotus-smoke", contracts: [{ id: config.chaincode }] }],
    organizations,
  };
}

function rateControl(rate: Rate) {
  if ("tps" in rate) return { type: "fixed-rate", opts: { tps: rate.tps } };
  if ("load" in rate) return { type: "fixed-load", opts: { transactionLoad: rate.load } };
  return { type: "linear-rate", opts: { startingTps: rate.from, finishingTps: rate.to } };
}

function benchmarkConfig(plan: readonly Round[], fixture: Fixture, dir: string, benchDir: string) {
  return {
    test: {
      name: `LOTUS ${fixture.runId}`,
      description: "LOTUS chaincode on a single-host Fabric development network",
      workers: { number: WORKERS },
      rounds: plan.map((round) => ({
        label: round.label,
        description: round.description,
        txNumber: round.txPerWorker * WORKERS,
        rateControl: rateControl(round.rate),
        workload: {
          module: join(benchDir, "workloads", "lotus.cjs"),
          arguments: {
            label: round.label,
            kind: round.kind,
            slots: round.slots,
            fills: round.fills,
            commitmentOffset: round.commitmentOffset,
            fixture: join(dir, "fixture.json"),
            outDir: dir,
          },
        },
      })),
    },
    monitors: {
      resource: [{ module: "docker", options: { interval: 5, containers: WATCHED_CONTAINERS } }],
    },
  };
}

export function writeCaliperConfig(
  config: GatewayConfig,
  plan: readonly Round[],
  fixture: Fixture,
  staff: readonly Staff[],
  dir: string,
  benchDir: string,
) {
  // The fixture holds permit secrets, and this folder is gitignored and private to the owner.
  writeFileSync(join(dir, "fixture.json"), JSON.stringify(fixture), { mode: 0o600 });
  const network = join(dir, "network.json");
  const benchmark = join(dir, "benchmark.json");
  writeJson(network, networkConfig(config, staff, dir));
  writeJson(benchmark, benchmarkConfig(plan, fixture, dir, benchDir));
  return { network, benchmark };
}
