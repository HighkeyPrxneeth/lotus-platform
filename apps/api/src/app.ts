import { mkdirSync, readFileSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import express, { type Express } from "express";
import { resolveConfig, StartupError, type Config } from "./config.ts";
import type { AppContext } from "./context.ts";
import { sessionMiddleware } from "./http/auth.ts";
import { apiNotFound, errorHandler } from "./http/errors.ts";
import { rateLimit, securityHeaders } from "./http/security.ts";
import { FabricLedger } from "./ledger/fabric.ts";
import { LocalLedger, localNetwork } from "./ledger/local.ts";
import type { Ledger } from "./ledger/types.ts";
import { anonymousRoutes } from "./routes/anonymous.ts";
import { documentRoutes } from "./routes/documents.ts";
import { draftRoutes } from "./routes/drafts.ts";
import { importRoutes } from "./routes/imports.ts";
import { invitationRoutes } from "./routes/invitations.ts";
import { ledgerRoutes } from "./routes/ledger.ts";
import { publicRoutes } from "./routes/public.ts";
import { receiptRoutes } from "./routes/receipts.ts";
import { sandboxRoutes } from "./routes/sandbox.ts";
import { sessionRoutes } from "./routes/session.ts";
import { webRoutes } from "./routes/web.ts";
import { workspaceRoutes } from "./routes/workspace.ts";
import { Sealer } from "./services/sealer.ts";
import { createStatusReader } from "./services/status.ts";
import { LedgerStream } from "./services/stream.ts";
import { openDatabase } from "./storage/database.ts";
import { IpfsStore } from "./storage/ipfs.ts";
import { claimLedgerProfile, loadKeyMaterial, receiptSigner } from "./storage/keys.ts";
import { createVault } from "./storage/vault.ts";

export interface LotusApp {
  app: Express;
  config: Config;
  db: DatabaseSync;
  ledger: Ledger;
  stream: LedgerStream;
  sealer: Sealer;
  /** Ends live streams, waits for in-flight commands and closes ledger connections and the database. */
  close(): Promise<void>;
}

function openLedger(config: Config, db: DatabaseSync): Ledger {
  if (config.mode === "local") {
    claimLedgerProfile(config.dataDir, { mode: "local", network: localNetwork(config.sandbox) });
    return new LocalLedger(db, { sandbox: config.sandbox, anonymityFloor: config.anonymityFloor });
  }
  // Fabric is selected explicitly and has no fallback: without its connection file
  // the API refuses to start rather than quietly committing to SQLite.
  if (!config.fabricConfigPath)
    throw new StartupError(
      "A Fabric connection file is required in fabric mode; local fallback is disabled.",
    );
  const { network } = JSON.parse(readFileSync(config.fabricConfigPath, "utf8")) as {
    network: string;
  };
  claimLedgerProfile(config.dataDir, { mode: "fabric", network });
  return new FabricLedger(db, config.fabricConfigPath, config.fireflyConfigPath);
}

/** Builds the HTTP application for one data directory and one ledger. */
export function createApp(input: Partial<Config> = {}): LotusApp {
  const config = resolveConfig(input);
  mkdirSync(config.dataDir, { recursive: true });
  const db = openDatabase(config.dbPath);
  let ledger: Ledger;
  try {
    ledger = openLedger(config, db);
  } catch (error) {
    db.close();
    throw error;
  }
  const ipfs = config.ipfsApi ? new IpfsStore(config.ipfsApi) : null;
  const keys = loadKeyMaterial(config.dataDir);
  const readStatus = createStatusReader(ledger, ipfs);
  const context: AppContext = {
    config,
    db,
    ledger,
    ipfs,
    keys,
    vault: createVault(keys.storageKey),
    signReceipt: receiptSigner(keys.receiptPrivate, ledger.options.network),
    stream: new LedgerStream({
      activity: ledger.activity,
      status: readStatus,
      heartbeatMs: config.heartbeatMs,
    }),
    readStatus,
  };

  const sealer = new Sealer(ledger, config.sealIntervalMs);
  sealer.start();

  const app = express();
  app.disable("x-powered-by");
  app.use(securityHeaders);
  app.use(express.json({ limit: "8mb" }));
  app.use("/api", rateLimit(), sessionMiddleware(db));
  for (const routes of [
    sessionRoutes,
    invitationRoutes,
    workspaceRoutes,
    documentRoutes,
    draftRoutes,
    receiptRoutes,
    importRoutes,
    publicRoutes,
    anonymousRoutes,
    sandboxRoutes,
    ledgerRoutes,
  ])
    app.use("/api", routes(context));
  app.use("/api", apiNotFound);
  if (config.webDist) app.use(webRoutes(config.webDist));
  app.use(errorHandler);

  return {
    app,
    config,
    db,
    ledger,
    stream: context.stream,
    sealer,
    async close() {
      context.stream.closeAll();
      await sealer.stop();
      await ledger.close();
      db.close();
    },
  };
}
