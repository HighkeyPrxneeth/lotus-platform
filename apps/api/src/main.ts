/**
 * Command-line entry point: picks a launch profile, loads its configuration, builds the app
 * and starts listening. Ctrl+C or SIGTERM shuts it down cleanly, and any startup problem is
 * printed as one readable line instead of a stack trace.
 */
import type { Server } from "node:http";
import { createApp, type LotusApp } from "./app.ts";
import { isProfile, loadConfig, StartupError, type Config, type Profile } from "./config.ts";

const USAGE = "Usage: node apps/api/src/main.ts [dev|local|sandbox|fabric] [--web]";

/**
 * Reads the launch profile: the first argument that is not a flag, else the LOTUS_PROFILE
 * variable, else "local". `--web` is the only flag accepted.
 */
function profileFromArgs(args: string[]): Profile {
  const unknownFlag = args.find((arg) => arg.startsWith("-") && arg !== "--web");
  if (unknownFlag) throw new StartupError(`Unknown option "${unknownFlag}". ${USAGE}`);
  const requested =
    args.find((arg) => !arg.startsWith("-")) ?? process.env.LOTUS_PROFILE ?? "local";
  if (!isProfile(requested)) throw new StartupError(`Unknown profile "${requested}". ${USAGE}`);
  return requested;
}

/** Fails fast when no Fabric peer answers, instead of serving a ledger that cannot commit. */
async function checkFabricReachable(service: LotusApp) {
  const status = await service.ledger.status();
  if (status.peers.length && status.peers.every((peer) => peer.status === "down"))
    throw new StartupError(
      `No Fabric peer is reachable (${status.peers.map((peer) => peer.name).join(", ")}): run \`npm run network:up\`.`,
    );
}

/** Starts the HTTP server. A port that is already taken becomes a one-line startup error. */
function listen(service: LotusApp, config: Config): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = service.app.listen(config.port, config.host, () => resolve(server));
    server.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "EADDRINUSE")
        reject(
          new StartupError(
            `Port ${config.port} on ${config.host} is already in use: stop the other process or set PORT.`,
          ),
        );
      else reject(error);
    });
  });
}

/** A short name for the ledger in use, shown in the startup line. */
function ledgerLabel(config: Config, service: LotusApp): string {
  if (config.mode === "fabric") return `Fabric via ${service.ledger.transport}`;
  return config.sandbox ? "local sandbox" : "local SQLite";
}

/** The line printed once the server listens: its address, ledger, document store and data folder. */
function startupLine(config: Config, server: Server, service: LotusApp): string {
  // With PORT=0 the system picks a free port, so the real one is read back from the server.
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : config.port;
  const documents = config.ipfsApi ? `, encrypted documents on IPFS ${config.ipfsApi}` : "";
  const web = config.webDist ? "web + API" : "API";
  return `LOTUS ${web}: http://${config.host}:${port} | ledger: ${ledgerLabel(config, service)}${documents} | data: ${config.dataDir}`;
}

async function main() {
  const args = process.argv.slice(2);
  const profile = profileFromArgs(args);
  const config = loadConfig(profile, process.env, { requireWeb: args.includes("--web") });
  const service = createApp(config);
  let server: Server;
  try {
    if (config.mode === "fabric") await checkFabricReachable(service);
    server = await listen(service, config);
  } catch (error) {
    // Release the database and ledger connections before reporting the failure.
    await service.close();
    throw error;
  }
  console.log(startupLine(config, server, service));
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
