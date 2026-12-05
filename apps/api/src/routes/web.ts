// Serves the built web app (apps/web/dist) from the same server as the API.
import { resolve, sep } from "node:path";
import express, { Router } from "express";

/** Serves the built web app, falling back to index.html for client-side routes. */
export function webRoutes(webDist: string): Router {
  const router = Router();
  const index = resolve(webDist, "index.html");
  const hashedAssets = resolve(webDist, "assets") + sep;
  router.use(
    express.static(webDist, {
      // Every response starts as no-store (security.ts). Two kinds of file are relaxed here.
      setHeaders: (res, path) => {
        // HTML must revalidate so a new build's hashed assets are picked up.
        if (path.endsWith(".html")) res.setHeader("Cache-Control", "no-cache");
        // The build names each bundle in assets/ after a hash of its content, so a new version
        // always has a new name and a cached copy can never be stale: keep it for a year.
        else if (path.startsWith(hashedAssets))
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      },
    }),
  );
  // Any other path is a page of the single-page app, which reads the URL itself.
  router.get("*", (_req, res) => res.sendFile(index));
  return router;
}
