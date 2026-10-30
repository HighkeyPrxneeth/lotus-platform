/**
 * Low-level HTTP client for the LOTUS API. Keeps the CSRF token from session responses, omits
 * cookies on anonymous and public routes (so relay submissions are unlinkable to a staff session),
 * and turns `{ error: { code, message } }` bodies into typed ApiErrors with plain-language text.
 */

export type ApiErrorCode =
  | "NETWORK_ERROR"
  | "UNREADABLE_RESPONSE"
  | "SIGN_IN_REQUIRED"
  | "CSRF_REQUIRED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "RATE_LIMIT"
  | "COMMIT_UNKNOWN"
  | "SERVICE_UNAVAILABLE"
  | "FIREFLY_UNAVAILABLE"
  | "REQUEST_FAILED"
  | (string & {});

const friendlyMessages: Partial<Record<ApiErrorCode, string>> = {
  NETWORK_ERROR: "Can’t reach LOTUS right now. Check your connection and try again.",
  UNREADABLE_RESPONSE: "The service sent a response that couldn’t be read. Try again in a moment.",
  SIGN_IN_REQUIRED: "Your session has ended. Sign in again to continue.",
  CSRF_REQUIRED: "Your session needs a refresh. Reload the page, then try again.",
  COMMIT_UNKNOWN:
    "The ledger didn’t confirm this in time. It’s safe to retry: the same request is never recorded twice.",
  SERVICE_UNAVAILABLE: "The ledger network is unavailable right now. Retry when it’s back.",
  FIREFLY_UNAVAILABLE: "The ledger gateway is unavailable right now. Retry when it’s back.",
};

/** Codes where the outcome is unknown, so a retry must reuse the same request id. */
export const RETRYABLE_CODES: ReadonlySet<string> = new Set([
  "COMMIT_UNKNOWN",
  "SERVICE_UNAVAILABLE",
  "FIREFLY_UNAVAILABLE",
  "NETWORK_ERROR",
]);

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  /** The message as the server sent it, before plain-language mapping. */
  readonly serverMessage: string | undefined;

  constructor(code: ApiErrorCode, status: number, serverMessage?: string) {
    super(friendlyMessages[code] ?? serverMessage ?? "Something went wrong. Try again.");
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.serverMessage = serverMessage;
  }

  get retryable(): boolean {
    return RETRYABLE_CODES.has(this.code);
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/** Plain-language text for any thrown value. */
export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "Something went wrong. Try again.";
}

let csrfToken: string | null = null;

export function setCsrfToken(token: string | null) {
  csrfToken = token;
}

export function getCsrfToken(): string | null {
  return csrfToken;
}

const isAnonymousPath = (path: string) =>
  path.startsWith("/anonymous/") || path.startsWith("/public/");

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
}

/** Calls `/api{path}` and returns the parsed JSON body. */
export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const anonymous = isAnonymousPath(path);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (csrfToken && !anonymous) headers["X-CSRF-Token"] = csrfToken;

  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? (options.body === undefined ? "GET" : "POST"),
      credentials: anonymous ? "omit" : "same-origin",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError("NETWORK_ERROR", 0);
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    if (!response.ok)
      throw new ApiError(
        response.status === 404 ? "NOT_FOUND" : "UNREADABLE_RESPONSE",
        response.status,
      );
    throw new ApiError("UNREADABLE_RESPONSE", response.status);
  }

  if (!response.ok) {
    const body = data as { error?: { code?: string; message?: string } } | null;
    throw new ApiError(
      body?.error?.code ?? (response.status === 404 ? "NOT_FOUND" : "REQUEST_FAILED"),
      response.status,
      body?.error?.message,
    );
  }
  if (data && typeof data === "object" && Object.hasOwn(data, "csrf")) {
    setCsrfToken((data as { csrf: string | null }).csrf);
  }
  return data as T;
}
