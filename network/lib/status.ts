// `npm run network:status`: one table row per container, then one per thing those containers
// serve (each peer's view of the channel, the chaincode definition, FireFly and IPFS).
import { channelHeight, queryCommitted } from "./fabric.ts";
import { containerStates } from "./docker.ts";
import { fireflyStatus, FIREFLY_URL } from "./firefly.ts";
import { CHAINCODE, CHANNEL, IPFS_API, ORGS, SERVICES } from "./settings.ts";

interface Row {
  component: string;
  state: string;
  detail: string;
}

/** Awaits a promise but returns its error instead of throwing, so one failure fills one row. */
const valueOrError = async <T>(promise: Promise<T>): Promise<T | Error> => {
  try {
    return await promise;
  } catch (error) {
    return error as Error;
  }
};

const firstLine = (error: Error) =>
  error.message.split("\n").find((line) => line.trim()) ?? "error";

async function ipfsStatus() {
  const response = await fetch(`${IPFS_API}/api/v0/id`, {
    method: "POST",
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as { ID: string; AgentVersion: string };
}

type ContainerStates = Awaited<ReturnType<typeof containerStates>>;
type Committed = Awaited<ReturnType<typeof queryCommitted>>;

function containerRow(service: string, containers: ContainerStates): Row {
  const container = containers.find((candidate) => candidate.service === service);
  let state = "absent";
  if (container) state = container.state + (container.health ? ` (${container.health})` : "");
  return { component: `container ${service}`, state, detail: "" };
}

/** `height` is null when it was not asked for, because the peer or tools container is down. */
function channelRow(peer: string, height: number | Error | null, notQueried: string): Row {
  const component = `channel ${CHANNEL} @ ${peer}`;
  if (typeof height === "number") return { component, state: "ok", detail: `height ${height}` };
  return { component, state: "down", detail: height ? firstLine(height) : notQueried };
}

/** `committed` is undefined when it was not asked for, and null when nothing is committed. */
function chaincodeRow(committed: Committed | Error | undefined, notQueried: string): Row {
  const component = `chaincode ${CHAINCODE.name}`;
  if (committed === undefined) return { component, state: "unknown", detail: notQueried };
  if (committed instanceof Error)
    return { component, state: "unknown", detail: firstLine(committed) };
  if (committed)
    return {
      component,
      state: "committed",
      detail: `version ${committed.version}, sequence ${committed.sequence}`,
    };
  return { component, state: "missing", detail: "not committed" };
}

/**
 * `answer` is the service's reply, the error it gave, or null when its container is not running.
 */
function serviceRow(component: string, answer: object | Error | null, okDetail: string): Row {
  if (answer instanceof Error) return { component, state: "down", detail: firstLine(answer) };
  if (answer) return { component, state: "ok", detail: okDetail };
  return { component, state: "down", detail: "not running" };
}

export async function collectStatus(): Promise<{ rows: Row[]; healthy: boolean }> {
  const containers = await containerStates();
  const running = (service: string) =>
    containers.some((container) => container.service === service && container.state === "running");
  // Peer queries run through the tools container, so they need it as well as the peer.
  const toolsUp = running("tools");
  const notQueried = toolsUp
    ? "peer not running"
    : "tools container stopped; run npm run network:up";
  // Every check starts at once; a check whose container is down is skipped (null or undefined).
  const [heights, committed, firefly, ipfs] = await Promise.all([
    Promise.all(
      ORGS.map((org) =>
        toolsUp && running(org.service) ? valueOrError(channelHeight(org)) : null,
      ),
    ),
    toolsUp && running("peer0-org1") ? valueOrError(queryCommitted()) : undefined,
    Promise.all(
      ORGS.map((org) => (running("firefly") ? valueOrError(fireflyStatus(org.namespace)) : null)),
    ),
    running("ipfs") ? valueOrError(ipfsStatus()) : null,
  ]);

  const rows: Row[] = SERVICES.map((service) => containerRow(service, containers));
  ORGS.forEach((org, i) => rows.push(channelRow(org.peer, heights[i]!, notQueried)));
  rows.push(chaincodeRow(committed, notQueried));
  ORGS.forEach((org, i) =>
    rows.push(serviceRow(`firefly ${org.namespace}`, firefly[i]!, `${FIREFLY_URL}/api`)),
  );
  const ipfsDetail = ipfs && !(ipfs instanceof Error) ? `${ipfs.AgentVersion} ${IPFS_API}` : "";
  rows.push(serviceRow("ipfs", ipfs, ipfsDetail));

  // Healthy: every container runs and every row after the container rows is ok or committed.
  const healthy =
    SERVICES.every(running) &&
    rows.slice(SERVICES.length).every((row) => ["ok", "committed"].includes(row.state));
  return { rows, healthy };
}

export function printTable(rows: Row[]) {
  const columns: (keyof Row)[] = ["component", "state", "detail"];
  const width = (column: keyof Row) =>
    Math.max(column.length, ...rows.map((row) => row[column].length));
  const line = (row: Row) =>
    columns
      .map((column) => row[column].padEnd(width(column)))
      .join("  ")
      .trimEnd();
  console.log(line({ component: "COMPONENT", state: "STATE", detail: "DETAIL" }));
  for (const row of rows) console.log(line(row));
}
