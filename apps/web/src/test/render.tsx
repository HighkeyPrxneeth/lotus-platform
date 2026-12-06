// Test helpers for rendering screens: renderWithApp mounts a component with the real app
// providers, and stubFetch replaces the network with canned API answers and records each call.
import { QueryClient } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { vi } from "vitest";
import { MemoryRouter } from "react-router";
import { AppProviders } from "@/app/providers";

/** Renders inside the real app providers and an in-memory router. */
export function renderWithApp(ui: ReactElement, { route = "/" }: { route?: string } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return {
    client,
    ...render(
      <AppProviders client={client}>
        <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
      </AppProviders>,
    ),
  };
}

/** A fetch stub answering by "METHOD /api/path" (query string ignored). */
export function stubFetch(routes: Record<string, { status?: number; body: unknown }>) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const fetchStub = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const method = init?.method ?? "GET";
    calls.push({
      method,
      path: url.pathname + url.search,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    const route = routes[`${method} ${url.pathname}`];
    if (!route)
      return new Response(
        JSON.stringify({ error: { code: "NOT_FOUND", message: "Endpoint not found." } }),
        { status: 404 },
      );
    return new Response(JSON.stringify(route.body), { status: route.status ?? 200 });
  };
  vi.stubGlobal("fetch", fetchStub);
  return calls;
}
