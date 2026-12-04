/**
 * Reads anyone may make without signing in: the public feed patients check for recalls, the
 * pack lookup behind the verify page, and the key patients encrypt side-effect reports to.
 */
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { Router } from "express";
import type { AppContext } from "../context.ts";
import { asyncRoute } from "../http/errors.ts";

const DAY_SECONDS = 86_400;
const gzipped = promisify(gzip);

/**
 * Anonymous reads. The feed is the domain's public projection (no operational lot
 * fields); verify adds custody legs reduced to roles and day-rounded dates.
 */
export function publicRoutes({ ledger, keys }: AppContext): Router {
  const router = Router();
  // Keyed by the feed object itself: while the ledger hands out the same cached feed it is
  // compressed once, and the entry goes away with the feed.
  const compressed = new WeakMap<object, Buffer>();

  router.get(
    "/public/feed",
    asyncRoute(async (req, res) => {
      const feed = await ledger.publicFeed();
      if (!req.acceptsEncodings("gzip")) {
        res.json({ ...feed, receiptKey: keys.receiptPublicJwk });
        return;
      }
      // Every patient downloads the whole feed on every check, and it compresses to about a fifth.
      let body = compressed.get(feed);
      if (!body) {
        body = await gzipped(JSON.stringify({ ...feed, receiptKey: keys.receiptPublicJwk }));
        compressed.set(feed, body);
      }
      res.set({ "Content-Type": "application/json", "Content-Encoding": "gzip" }).send(body);
    }),
  );

  router.get(
    "/public/verify",
    asyncRoute(async (req, res) => {
      const { code, lot, namespace } = req.query;
      const feed = await ledger.publicFeed();
      // The product code and lot number printed on the pack; the code system is optional.
      const matches = feed.lots.filter(
        (candidate) =>
          candidate.code === code &&
          candidate.lotNumber === lot &&
          (!namespace || candidate.namespace === namespace),
      );
      const isMatch = (lotId: string) => matches.some((match) => match.id === lotId);
      const scope = await ledger.snapshot(ledger.publicReader());
      const roleOf = (orgId: string | null) =>
        scope.organizations.find((org) => org.id === orgId)?.type;
      // Each hop the pack took, showing only the kind of organization at each end and the day
      // (rounded down to midnight UTC), never which organization or the exact time.
      const custody = scope.shipments
        .filter((shipment) => isMatch(shipment.lotId))
        .map((shipment) => ({
          lotId: shipment.lotId,
          status: shipment.status,
          fromRole: roleOf(shipment.fromOrgId),
          toRole: roleOf(shipment.toOrgId),
          day: Math.floor(shipment.createdAt / DAY_SECONDS) * DAY_SECONDS,
        }));
      res.json({
        matches,
        custody,
        recalls: feed.recalls.filter(
          (recall) => recall.lotId !== undefined && isMatch(recall.lotId),
        ),
        checkedAt: Date.now(),
      });
    }),
  );

  router.get("/public/safety-key", (_req, res) => {
    res.json({ jwk: keys.safetyPublicJwk });
  });

  return router;
}
