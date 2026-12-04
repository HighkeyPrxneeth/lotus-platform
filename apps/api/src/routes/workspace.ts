/**
 * The signed-in staff workspace: the data the console shows, the one endpoint every ledger
 * command goes through, the audit journal, and the integrations health page.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Router } from "express";
import { repoRoot } from "../config.ts";
import { requireRole, type AppContext } from "../context.ts";
import { actorOf, authenticated } from "../http/auth.ts";
import { asyncRoute } from "../http/errors.ts";
import type { IpfsStore } from "../storage/ipfs.ts";

/** Reads a measurement file written by the benchmark and acceptance tools, if present. */
function readEvidence(path: string): unknown {
  const file = resolve(repoRoot, path);
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
}

/**
 * Whether document storage works. Without IPFS, documents sit encrypted in SQLite, which is
 * always there; with IPFS, asking for its version shows whether it answers.
 */
async function documentStorageStatus(ipfs: IpfsStore | null): Promise<Record<string, unknown>> {
  const status: Record<string, unknown> = {
    type: ipfs ? "ipfs" : "encrypted-sqlite",
    connected: !ipfs,
  };
  if (ipfs) {
    try {
      status.version = (await ipfs.health()).Version;
      status.connected = true;
    } catch (error) {
      status.error = (error as Error).message;
    }
  }
  return status;
}

/** The signed-in workspace: scoped snapshot, command submission, audit journal, integrations. */
export function workspaceRoutes({ config, db, ledger, ipfs, signReceipt }: AppContext): Router {
  const router = Router();

  router.get(
    "/workspace",
    authenticated,
    asyncRoute(async (req, res) => {
      // The snapshot holds only what this user's role and organization may see.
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
      // Dispense receipts are signed here, so a patient can later check one came from this network.
      if (result.receipt) result.receipt = signReceipt(result.receipt);
      if (result.receipts) result.receipts = result.receipts.map(signReceipt);
      // A revoked staff member's account is disabled and every session of theirs ends at once.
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
      const documentStorage = await documentStorageStatus(ipfs);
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
