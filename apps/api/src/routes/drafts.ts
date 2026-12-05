// Saves and loads each staff member's unfinished forms (drafts), such as a queue of fills
// at the pharmacy counter, so they survive a page reload.
import { Router } from "express";
import type { AppContext } from "../context.ts";
import { actorOf, authenticated } from "../http/auth.ts";
import { sendError } from "../http/errors.ts";

/** Largest draft accepted, in characters of JSON. */
const MAX_DRAFT_LENGTH = 200_000;

/**
 * Per-user form drafts. Drafts can hold permit secrets typed into a dispense form, so
 * they are sealed at rest and an upsert never overwrites another user's draft id.
 */
export function draftRoutes({ db, vault }: AppContext): Router {
  const router = Router();

  router.put("/drafts/:id", authenticated, (req, res) => {
    const user = actorOf(req.user);
    const serialized = JSON.stringify(req.body);
    if (serialized.length > MAX_DRAFT_LENGTH)
      return void res.status(413).json({ error: { message: "Draft is too large." } });
    // The WHERE on the update means a draft id that belongs to someone else is left untouched,
    // so no row changes; that is reported as a conflict rather than as saved.
    const { changes } = db
      .prepare(
        "INSERT INTO drafts VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value,updatedAt=excluded.updatedAt WHERE drafts.userId=excluded.userId",
      )
      .run(
        String(req.params.id).slice(0, 100),
        user.id,
        vault.seal(Buffer.from(serialized)).toString("base64"),
        Date.now(),
      );
    if (Number(changes) === 0)
      return sendError(res, 409, "DRAFT_ID_TAKEN", "This draft name belongs to another account.");
    res.json({ ok: true });
  });

  router.get("/drafts/:id", authenticated, (req, res) => {
    const row = db
      .prepare("SELECT value FROM drafts WHERE id=? AND userId=?")
      .get(String(req.params.id), actorOf(req.user).id) as { value: string } | undefined;
    res.json({
      draft: row ? JSON.parse(vault.open(Buffer.from(row.value, "base64")).toString()) : null,
    });
  });

  return router;
}
