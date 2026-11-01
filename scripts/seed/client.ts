import { randomUUID } from "node:crypto";

export type ApiResponse = Record<string, any> & { status: number };

/** A cookie-keeping API client, used to seed records the way a browser would create them. */
export function apiClient(base: string) {
  let cookie = "";
  let csrf = "";
  return {
    async call(path: string, body?: unknown): Promise<ApiResponse> {
      const response = await fetch(`${base}/api${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
          ...(csrf ? { "X-CSRF-Token": csrf } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const setCookie = response.headers.get("set-cookie");
      if (setCookie) cookie = setCookie.split(";")[0]!;
      const data = (await response.json()) as Record<string, any>;
      if (data.csrf) csrf = data.csrf;
      if (!response.ok) throw new Error(`${path}: ${JSON.stringify(data.error ?? data)}`);
      return { ...data, status: response.status };
    },
    async command(command: string, payload: unknown): Promise<Record<string, any>> {
      return (await this.call("/commands", { command, payload, requestId: randomUUID() })).result;
    },
  };
}

export type ApiClient = ReturnType<typeof apiClient>;
