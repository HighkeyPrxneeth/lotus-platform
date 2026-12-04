/**
 * Tests for staff accounts: first-run setup, invitations, sign-in and sign-out, and the
 * protections on signed-in writes (a CSRF token and a same-origin check).
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { client, STAFF_ROLES, staffWorkspace, startService } from "./support/harness.ts";

test("first-run setup, invitations, sessions and scoped organizations", async (t) => {
  const { base } = await startService(t);
  const anonymous = client(base);
  assert.equal((await anonymous.call("/session")).setupRequired, true);

  const { operator, staff } = await staffWorkspace(base);
  for (const [name, role] of STAFF_ROLES)
    assert.equal((await staff[name].call("/workspace")).user.role, role);
  assert.equal((await anonymous.call("/workspace")).status, 401);
  assert.equal(
    (await staff.Manufacturer.command("createOrganization", { name: "Wrong", type: "pharmacy" }))
      .status,
    403,
  );

  const session = await operator.call("/session");
  assert.equal(session.setupRequired, false);
  assert.equal(session.ledger, "local");
  assert.equal(session.transport, "sqlite");
  assert.equal(session.network, "lotus-local-v2");
  assert.equal(session.sandbox, false);

  const second = await client(base).call("/setup", {
    email: "second@example.test",
    password: "Second-operator-passphrase-1",
  });
  assert.equal(second.status, 409);
  assert.equal(second.error.code, "SETUP_COMPLETE");
});

test("sign-in rejects wrong passwords, and sessions require CSRF and same-origin writes", async (t) => {
  const { base } = await startService(t);
  await staffWorkspace(base);
  const wrong = await client(base).call("/login", {
    email: "manufacturer@example.test",
    password: "Wrong-passphrase-123",
  });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.error.code, "INVALID_LOGIN");

  const login = await fetch(`${base}/api/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "manufacturer@example.test",
      password: "Staff-test-passphrase-123",
    }),
  });
  assert.equal(login.status, 200);
  const setCookie = login.headers.get("set-cookie") ?? "";
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Strict/i);
  const cookie = setCookie.split(";")[0]!;
  const { csrf } = (await login.json()) as { csrf: string };

  const post = (headers: Record<string, string>) =>
    fetch(`${base}/api/drafts/csrf-check`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: cookie, ...headers },
      body: JSON.stringify({ value: 1 }),
    });
  assert.equal(((await (await post({})).json()) as any).error.code, "CSRF_REQUIRED");
  const crossSite = await post({ "X-CSRF-Token": csrf, Origin: "https://attacker.example" });
  assert.equal(crossSite.status, 403);
  assert.equal(((await crossSite.json()) as any).error.code, "ORIGIN_REJECTED");
  assert.equal((await post({ "X-CSRF-Token": csrf })).status, 200);

  const logout = await fetch(`${base}/api/logout`, {
    method: "POST",
    headers: { Cookie: cookie, "X-CSRF-Token": csrf },
  });
  assert.equal(logout.status, 200);
  const after = await fetch(`${base}/api/workspace`, { headers: { Cookie: cookie } });
  assert.equal(after.status, 401);
});

test("invitation tokens are single-use and the invitation preview hides the token owner", async (t) => {
  const { base } = await startService(t);
  const { operator, orgs } = await staffWorkspace(base);
  const invitation = await operator.call("/invitations", {
    name: "Second manufacturer staff",
    email: "second.maker@example.test",
    role: "manufacturer",
    orgId: orgs.Manufacturer,
  });
  const token = invitation.url.split("=")[1];
  const preview = await client(base).call(`/invitations/${token}`);
  assert.deepEqual(
    { name: preview.name, email: preview.email, role: preview.role },
    { name: "Second manufacturer staff", email: "second.maker@example.test", role: "manufacturer" },
  );
  assert.equal(
    (
      await operator.call("/invitations", {
        email: "x@example.test",
        role: "pharmacy",
        orgId: orgs.Manufacturer,
      })
    ).error.code,
    "INVALID_ORGANIZATION",
  );
  const waiting = (await operator.call("/invitations")).pending;
  assert.equal(waiting.length, 1);
  assert.equal(JSON.stringify(waiting).includes(token!), false, "a listing never holds the link");
  assert.equal((await client(base).call("/invitations")).status, 401);
  assert.equal(
    (await client(base).call("/join", { token, password: "Joined-passphrase-1234" })).status,
    201,
  );
  assert.deepEqual((await operator.call("/invitations")).pending, []);
  assert.equal(
    (await client(base).call("/join", { token, password: "Joined-passphrase-1234" })).status,
    404,
  );
  assert.equal((await client(base).call(`/invitations/${token}`)).error.code, "INVITATION_EXPIRED");
});
