// A tiny HTTP client for the LOTUS API, shared by the demo seeder and the care browser journey.
import { randomUUID } from "node:crypto";

type ApiResponse = Record<string, any> & { status: number };

/**
 * A cookie-keeping API client, used to seed records the way a browser would create them. It keeps
 * the session cookie the API sets, and the CSRF token (a per-session secret the API requires on
 * every write, so another website cannot post on the user's behalf) from any response that has one.
 */
export function apiClient(baseUrl: string) {
  let cookie = "";
  let csrf = "";
  return {
    /** GET when there is no body, POST otherwise. Throws on any error status. */
    async call(path: string, body?: unknown): Promise<ApiResponse> {
      const response = await fetch(`${baseUrl}/api${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
          ...(csrf ? { "X-CSRF-Token": csrf } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const setCookie = response.headers.get("set-cookie");
      // Keep only `name=value`; the attributes after the first `;` are for browsers.
      if (setCookie) cookie = setCookie.split(";")[0]!;
      const data = (await response.json()) as Record<string, any>;
      if (data.csrf) csrf = data.csrf;
      if (!response.ok) throw new Error(`${path}: ${JSON.stringify(data.error ?? data)}`);
      return { ...data, status: response.status };
    },
    /** Runs one ledger command and returns its result. A fresh request ID makes each call new. */
    async command(command: string, payload: unknown): Promise<Record<string, any>> {
      return (await this.call("/commands", { command, payload, requestId: randomUUID() })).result;
    },
  };
}

export type ApiClient = ReturnType<typeof apiClient>;
