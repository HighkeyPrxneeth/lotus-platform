// Tests for the data hooks: what each change of signed-in person leaves behind in the query cache.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { createQueryClient } from "@/app/providers";
import { pharmacist, session } from "@/test/fixtures";
import { stubFetch } from "@/test/render";
import { ApiError } from "./client";
import { queryKeys, useLogin, useLogout } from "./queries";

/** Fills the cache the way a working staff session does, private answers included. */
function seedStaffCaches(client: QueryClient) {
  client.setQueryData(queryKeys.session, session(pharmacist));
  client.setQueryData(queryKeys.workspace, { lots: [] });
  client.setQueryData(queryKeys.report("report-1"), { text: "decrypted side-effect report" });
  client.setQueryData(queryKeys.receipt("receipt-1"), { id: "receipt-1" });
  client.setQueryData(queryKeys.draft("fills_member_1"), { items: [] });
  client.setQueryData(queryKeys.invitations, [{ email: "new@northside.test" }]);
  client.setQueryData(queryKeys.ledgerActivity, { items: [] });
  client.setQueryData(["document-digest", "document-1"], "abc123");
}

/** The first part of every cache key still held. */
const cachedKeys = (client: QueryClient) =>
  client
    .getQueryCache()
    .getAll()
    .map((query) => query.queryKey[0]);

const wrapperFor =
  (client: QueryClient) =>
  ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );

describe("cached staff answers", () => {
  it("are all dropped on sign-out, keeping only the signed-out session", async () => {
    stubFetch({ "POST /api/logout": { body: { ok: true } } });
    const client = new QueryClient();
    seedStaffCaches(client);

    const { result } = renderHook(() => useLogout(), { wrapper: wrapperFor(client) });
    await act(() => result.current.mutateAsync());

    expect(cachedKeys(client)).toEqual(["session"]);
    expect(client.getQueryData(queryKeys.session)).toMatchObject({ user: null, csrf: null });
  });

  it("are all dropped when someone else signs in, so they never see the last person's data", async () => {
    stubFetch({ "POST /api/login": { body: { user: pharmacist, csrf: "new-token" } } });
    const client = new QueryClient();
    seedStaffCaches(client);

    const { result } = renderHook(() => useLogin(), { wrapper: wrapperFor(client) });
    await act(() => result.current.mutateAsync({ email: "a@b.test", password: "x" }));

    expect(cachedKeys(client)).toEqual(["session"]);
  });

  it("are dropped when a request finds the session has expired, all but the failed request", async () => {
    const client = createQueryClient();
    seedStaffCaches(client);

    await client
      .fetchQuery({
        queryKey: queryKeys.audit,
        queryFn: () => Promise.reject(new ApiError("SIGN_IN_REQUIRED", 401)),
        retry: false,
      })
      .catch(() => undefined);

    // The failed request stays (in its error state) so a screen still showing it does not refetch
    // in a loop; it holds no answer, and the next sign-in drops it.
    expect(cachedKeys(client)).toEqual(["session", "audit"]);
    expect(client.getQueryData(queryKeys.audit)).toBeUndefined();
    expect(client.getQueryData(queryKeys.session)).toMatchObject({ user: null, csrf: null });
  });
});
