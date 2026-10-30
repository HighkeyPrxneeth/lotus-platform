import { channelHeight, queryCommitted } from "./fabric.ts";
import { containerStates } from "./docker.ts";
import { fireflyStatus, FIREFLY_URL } from "./firefly.ts";
import { CHAINCODE, CHANNEL, IPFS_API, ORGS, SERVICES } from "./settings.ts";

interface Row {
  component: string;
  state: string;
  detail: string;
}

const settle = async <T>(promise: Promise<T>): Promise<T | Error> => {
  try {
    return await promise;
  } catch (error) {
    return error as Error;
  }
};

const firstLine = (error: Error) => error.message.split("\n").find((l) => l.trim()) ?? "error";

async function ipfsStatus() {
  const response = await fetch(`${IPFS_API}/api/v0/id`, {
    method: "POST",
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as { ID: string; AgentVersion: string };
}

export async function collectStatus(): Promise<{ rows: Row[]; healthy: boolean }> {
  const containers = await containerStates();
  const running = (service: string) =>
    containers.some((c) => c.service === service && c.state === "running");
  const toolsUp = running("tools");
  const unqueried = toolsUp
    ? "peer not running"
    : "tools container stopped; run npm run network:up";
  const [heights, committed, firefly, ipfs] = await Promise.all([
    Promise.all(
      ORGS.map((org) => (toolsUp && running(org.service) ? settle(channelHeight(org)) : null)),
    ),
    toolsUp && running("peer0-org1") ? settle(queryCommitted()) : undefined,
    Promise.all(
      ORGS.map((org) => (running("firefly") ? settle(fireflyStatus(org.namespace)) : null)),
    ),
    running("ipfs") ? settle(ipfsStatus()) : null,
  ]);

  const rows: Row[] = SERVICES.map((service) => {
    const c = containers.find((x) => x.service === service);
    return {
      component: `container ${service}`,
      state: c ? c.state + (c.health ? ` (${c.health})` : "") : "absent",
      detail: "",
    };
  });
  ORGS.forEach((org, i) => {
    const height = heights[i];
    rows.push({
      component: `channel ${CHANNEL} @ ${org.peer}`,
      state: typeof height === "number" ? "ok" : "down",
      detail:
        typeof height === "number" ? `height ${height}` : height ? firstLine(height) : unqueried,
    });
  });
  rows.push({
    component: `chaincode ${CHAINCODE.name}`,
    state:
      committed === undefined || committed instanceof Error
        ? "unknown"
        : committed
          ? "committed"
          : "missing",
    detail:
      committed === undefined
        ? unqueried
        : committed instanceof Error
          ? firstLine(committed)
          : committed
            ? `version ${committed.version}, sequence ${committed.sequence}`
            : "not committed",
  });
  ORGS.forEach((org, i) => {
    const status = firefly[i];
    rows.push({
      component: `firefly ${org.namespace}`,
      state: status && !(status instanceof Error) ? "ok" : "down",
      detail:
        status instanceof Error ? firstLine(status) : status ? `${FIREFLY_URL}/api` : "not running",
    });
  });
  rows.push({
    component: "ipfs",
    state: ipfs && !(ipfs instanceof Error) ? "ok" : "down",
    detail:
      ipfs instanceof Error
        ? firstLine(ipfs)
        : ipfs
          ? `${ipfs.AgentVersion} ${IPFS_API}`
          : "not running",
  });

  const healthy =
    SERVICES.every(running) &&
    rows.slice(SERVICES.length).every((r) => ["ok", "committed"].includes(r.state));
  return { rows, healthy };
}

export function printTable(rows: Row[]) {
  const width = (key: keyof Row) => Math.max(key.length, ...rows.map((r) => r[key].length));
  const columns: (keyof Row)[] = ["component", "state", "detail"];
  const line = (r: Row) =>
    columns
      .map((k) => r[k].padEnd(width(k)))
      .join("  ")
      .trimEnd();
  console.log(line({ component: "COMPONENT", state: "STATE", detail: "DETAIL" }));
  for (const row of rows) console.log(line(row));
}
