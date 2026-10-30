import type { Server } from "node:http";
import { createApp, type LotusApp } from "./app.ts";
import { isProfile, loadConfig, StartupError, type Config, type Profile } from "./config.ts";

const USAGE = "Usage: node apps/api/src/main.ts [dev|local|sandbox|fabric] [--web]";

/** Fails fast when no Fabric peer answers, instead of serving a ledger that cannot commit. */
async function checkFabricReachable(service: LotusApp) {
  const status = await service.ledger.status();
  if (status.peers.length && status.peers.every((peer) => peer.status === "down"))
    throw new StartupError(
      `No Fabric peer is reachable (${status.peers.map((p) => p.name).join(", ")}): run \`npm run network:up\`.`,
    );
}

function listen(service: LotusApp, config: Config): Promise<Server> {
  return new Promise((done, fail) => {
    const server = service.app.listen(config.port, config.host, () => done(server));
    server.on("error", (error: NodeJS.ErrnoException) =>
      fail(
        error.code === "EADDRINUSE"
          ? new StartupError(
              `Port ${config.port} on ${config.host} is already in use: stop the other process or set PORT.`,
            )
          : error,
      ),
    );
  });
}

function describe(config: Config, server: Server, service: LotusApp) {
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : config.port;
  const ledger =
    config.mode === "fabric"
      ? `Fabric via ${service.ledger.transport}`
      : config.sandbox
        ? "local sandbox"
        : "local SQLite";
  const documents = config.ipfsApi ? `, encrypted documents on IPFS ${config.ipfsApi}` : "";
  const web = config.webDist ? "web + API" : "API";
  return `LOTUS ${web}: http://${config.host}:${port} | ledger: ${ledger}${documents} | data: ${config.dataDir}`;
}

async function main() {
  const args = process.argv.slice(2);
  const unknownFlag = args.find((arg) => arg.startsWith("-") && arg !== "--web");
  if (unknownFlag) throw new StartupError(`Unknown option "${unknownFlag}". ${USAGE}`);
  const requested =
    args.find((arg) => !arg.startsWith("-")) ?? process.env.LOTUS_PROFILE ?? "local";
  if (!isProfile(requested)) throw new StartupError(`Unknown profile "${requested}". ${USAGE}`);
  const profile: Profile = requested;
  const config = loadConfig(profile, process.env, { requireWeb: args.includes("--web") });
  const service = createApp(config);
  let server: Server;
  try {
    if (config.mode === "fabric") await checkFabricReachable(service);
    server = await listen(service, config);
  } catch (error) {
    await service.close();
    throw error;
  }
  console.log(describe(config, server, service));
  const stop = () => {
    // Stop accepting connections, end live streams, let in-flight commands commit, then exit.
    server.close();
    server.closeIdleConnections();
    service.close().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

main().catch((error: Error) => {
  console.error(
    error instanceof StartupError
      ? `LOTUS: ${error.message}`
      : `LOTUS failed to start: ${error.message}`,
  );
  process.exit(1);
});
