import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Router } from "express";
import { repoRoot } from "../config.ts";
import { requireRole, type AppContext } from "../context.ts";
import { actorOf, authenticated } from "../http/auth.ts";
import { asyncRoute } from "../http/errors.ts";

/** Reads a measurement file written by the benchmark and acceptance tools, if present. */
function readEvidence(path: string): unknown {
  const file = resolve(repoRoot, path);
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
}

/** The signed-in workspace: scoped snapshot, command submission, audit journal, integrations. */
export function workspaceRoutes({ config, db, ledger, ipfs, signReceipt }: AppContext): Router {
  const router = Router();

  router.get(
    "/workspace",
    authenticated,
    asyncRoute(async (req, res) => {
      res.json({
        ...(await ledger.snapshot(actorOf(req.user))),
        user: req.user,
        ledger: ledger.mode,
        transport: ledger.transport,
        network: ledger.options.network,
        checkedAt: Date.now(),
        sandbox: config.sandbox,
      });
    }),
  );

  router.post(
    "/commands",
    authenticated,
    asyncRoute(async (req, res) => {
      const { command, payload, requestId } = req.body;
      const result = await ledger.run(actorOf(req.user), command, payload || {}, requestId);
      if (result.receipt) result.receipt = signReceipt(result.receipt);
      if (result.receipts) result.receipts = result.receipts.map(signReceipt);
      if (command === "revokeActor") {
        db.prepare("UPDATE users SET active=0 WHERE id=?").run(payload.id);
        db.prepare("DELETE FROM sessions WHERE userId=?").run(payload.id);
      }
      res.json({ status: "committed", ledger: ledger.mode, result });
    }),
  );

  router.get(
    "/audit",
    authenticated,
    asyncRoute(async (req, res) => {
      requireRole(req.user, ["operator", "auditor"], "Audit scope required.");
      const rows = db
        .prepare(
          "SELECT seq,requestId,txId,actorId,command,at FROM journal ORDER BY seq DESC LIMIT 200",
        )
        .all();
      res.json({
        rows,
        ledger: ledger.mode,
        note:
          ledger.mode === "fabric"
            ? "Application journal; authoritative commits reside in Fabric."
            : "Committed local operation journal.",
      });
    }),
  );

  router.get(
    "/integrations",
    authenticated,
    asyncRoute(async (req, res) => {
      requireRole(req.user, ["operator", "auditor"], "Operator or auditor scope required.");
      const documentStorage: Record<string, unknown> = {
        type: ipfs ? "ipfs" : "encrypted-sqlite",
        connected: !ipfs,
      };
      if (ipfs) {
        try {
          documentStorage.version = (await ipfs.health()).Version;
          documentStorage.connected = true;
        } catch (error) {
          documentStorage.error = (error as Error).message;
        }
      }
      res.json({
        checkedAt: Date.now(),
        ledger: ledger.mode,
        transport: ledger.transport,
        network: ledger.options.network,
        firefly: await ledger.fireflyHealth(),
        documentStorage,
        caliper: readEvidence("test-results/caliper/latest.json"),
        verification: readEvidence("test-results/firefly/acceptance.json"),
      });
    }),
  );

  return router;
}
