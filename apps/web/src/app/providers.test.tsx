// Tests for the shared query client's handling of an expired staff session.
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useAudit } from "@/lib/api/queries";
import { pharmacist, session } from "@/test/fixtures";
import { stubFetch } from "@/test/render";
import { AppProviders, createQueryClient } from "./providers";

function AuditBody() {
  const audit = useAudit();
  return <p>{audit.isError ? "audit error" : "loading audit"}</p>;
}

describe("an expired session", () => {
  it("is asked about once, even by a staff query that stays on screen", async () => {
    // The console normally leaves for sign-in at once; here nothing unmounts the query, which is
    // when clearing the cache must not make it fetch again and again.
    const calls = stubFetch({
      "GET /api/session": { body: session(pharmacist) },
      "GET /api/audit": {
        status: 401,
        body: { error: { code: "SIGN_IN_REQUIRED", message: "Sign in again." } },
      },
    });
    render(
      <AppProviders client={createQueryClient()}>
        <AuditBody />
      </AppProviders>,
    );
    await act(() => new Promise((resolve) => setTimeout(resolve, 500)));
    expect(calls.filter((call) => call.path.startsWith("/api/audit")).length).toBe(1);
    expect(screen.getByText("audit error")).toBeInTheDocument();
  });
});
