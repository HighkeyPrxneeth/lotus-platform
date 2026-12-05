// Tests for the data hooks: what signing out leaves behind in the query cache.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { pharmacist, session } from "@/test/fixtures";
import { stubFetch } from "@/test/render";
import { queryKeys, useLogout } from "./queries";

describe("useLogout", () => {
  it("drops every cached staff answer, keeping only the signed-out session", async () => {
    stubFetch({ "POST /api/logout": { body: { ok: true } } });
    const client = new QueryClient();
    client.setQueryData(queryKeys.session, session(pharmacist));
    client.setQueryData(queryKeys.workspace, { lots: [] });
    client.setQueryData(queryKeys.report("report-1"), { text: "decrypted side-effect report" });
    client.setQueryData(queryKeys.receipt("receipt-1"), { id: "receipt-1" });
    client.setQueryData(queryKeys.draft("fills_member_1"), { items: [] });
    client.setQueryData(queryKeys.invitations, [{ email: "new@northside.test" }]);
    client.setQueryData(queryKeys.ledgerActivity, { items: [] });
    client.setQueryData(["document-digest", "document-1"], "abc123");
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useLogout(), { wrapper });
    await act(() => result.current.mutateAsync());

    const cachedKeys = client
      .getQueryCache()
      .getAll()
      .map((query) => query.queryKey[0]);
    expect(cachedKeys).toEqual(["session"]);
    expect(client.getQueryData(queryKeys.session)).toMatchObject({ user: null, csrf: null });
  });
});
