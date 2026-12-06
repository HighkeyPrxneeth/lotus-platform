// Tests for the API client (error mapping, network failures, the CSRF token) and for runCommand
// keeping its request id across retries.
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, getCsrfToken, request, setCsrfToken } from "./client";
import { runCommand } from "./endpoints";
import { stubFetch } from "@/test/render";

afterEach(() => {
  setCsrfToken(null);
  sessionStorage.clear();
});

describe("request", () => {
  it("maps API error bodies to typed errors with the server's plain message", async () => {
    stubFetch({
      "POST /api/login": {
        status: 401,
        body: { error: { code: "INVALID_LOGIN", message: "Email or password is incorrect." } },
      },
    });
    const error = await request("/login", { body: {} }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      code: "INVALID_LOGIN",
      status: 401,
      message: "Email or password is incorrect.",
    });
  });

  it("replaces technical codes with plain-language messages", async () => {
    stubFetch({
      "GET /api/workspace": {
        status: 401,
        body: { error: { code: "SIGN_IN_REQUIRED", message: "Sign in to this workspace." } },
      },
    });
    await expect(request("/workspace")).rejects.toMatchObject({
      code: "SIGN_IN_REQUIRED",
      message: "Your session has ended. Sign in again to continue.",
    });
  });

  it("reports network failures as NETWORK_ERROR", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
    await expect(request("/session")).rejects.toMatchObject({
      code: "NETWORK_ERROR",
      retryable: true,
    });
  });

  it("stores the CSRF token from session responses and sends it on staff requests only", async () => {
    const seen: {
      url: string;
      headers: Record<string, string>;
      credentials?: RequestCredentials;
    }[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push({
        url: String(input),
        headers: init?.headers as Record<string, string>,
        credentials: init?.credentials,
      });
      return new Response(JSON.stringify({ csrf: "token-1", user: null }));
    });
    await request("/session");
    expect(getCsrfToken()).toBe("token-1");
    await request("/workspace");
    await request("/public/feed");
    expect(seen[1]?.headers["X-CSRF-Token"]).toBe("token-1");
    expect(seen[2]?.headers["X-CSRF-Token"]).toBeUndefined();
    expect(seen[2]?.credentials).toBe("omit");
  });
});

describe("runCommand", () => {
  it("reuses the request id when retrying after an unknown outcome", async () => {
    const calls = stubFetch({
      "POST /api/commands": {
        status: 503,
        body: { error: { code: "COMMIT_UNKNOWN", message: "Unknown" } },
      },
    });
    await expect(runCommand("ship", { lotId: "0x1", quantity: "5" })).rejects.toMatchObject({
      code: "COMMIT_UNKNOWN",
    });
    await expect(runCommand("ship", { lotId: "0x1", quantity: "5" })).rejects.toBeInstanceOf(
      ApiError,
    );
    const ids = calls.map((call) => (call.body as { requestId: string }).requestId);
    expect(ids[0]).toBeTruthy();
    expect(ids[1]).toBe(ids[0]);
  });

  it("uses a fresh request id after a definite rejection", async () => {
    const calls = stubFetch({
      "POST /api/commands": {
        status: 400,
        body: { error: { code: "LOT_RECALLED", message: "Recalled." } },
      },
    });
    await runCommand("ship", { lotId: "0x1" }).catch(() => undefined);
    await runCommand("ship", { lotId: "0x1" }).catch(() => undefined);
    const ids = calls.map((call) => (call.body as { requestId: string }).requestId);
    expect(ids[1]).not.toBe(ids[0]);
  });
});
