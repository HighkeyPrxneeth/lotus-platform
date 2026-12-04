/** Serves the built web app (apps/web/dist) from the same server as the API. */
import { resolve } from "node:path";
import express, { Router } from "express";

/** Serves the built web app, falling back to index.html for client-side routes. */
export function webRoutes(webDist: string): Router {
  const router = Router();
  const index = resolve(webDist, "index.html");
  router.use(
    express.static(webDist, {
      setHeaders: (res, path) => {
        // HTML must revalidate so a new build's hashed assets are picked up.
        if (path.endsWith(".html")) res.setHeader("Cache-Control", "no-cache");
      },
    }),
  );
  // Any other path is a page of the single-page app, which reads the URL itself.
  router.get("*", (_req, res) => res.sendFile(index));
  return router;
}
