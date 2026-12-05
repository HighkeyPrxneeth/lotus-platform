/**
 * Low-level HTTP client for the LOTUS API. Keeps the CSRF token from session responses, omits
 * cookies on anonymous and public routes (so relay submissions are unlinkable to a staff session),
 * and turns `{ error: { code, message } }` bodies into typed ApiErrors with plain-language text.
 *
 * CSRF (cross-site request forgery) is a trick where another website makes the browser send a
 * request carrying the person's cookies. Every write therefore also carries a token that only
 * this app's pages know.
 */

/**
 * Error codes the app treats specially. `string & {}` still allows any other code the server
 * sends, while editors keep suggesting the known ones.
 */
type ApiErrorCode =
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

/** Plain-language messages that replace the server's text for these codes. */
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

/** A failed API call. `message` is the text to show; `code` and `status` are for decisions. */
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

  /** True when the request may or may not have taken effect, so retrying it is the right move. */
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

/** The current session's CSRF token, kept in memory only. */
let csrfToken: string | null = null;

/** Replaces the CSRF token (null after signing out). */
export function setCsrfToken(token: string | null) {
  csrfToken = token;
}

export function getCsrfToken(): string | null {
  return csrfToken;
}

/** Routes that must never be linked to a signed-in person: no cookies, no CSRF token. */
const isAnonymousPath = (path: string) =>
  path.startsWith("/anonymous/") || path.startsWith("/public/");

interface RequestOptions {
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
      // With no method given: GET without a body, POST with one.
      method: options.method ?? (options.body === undefined ? "GET" : "POST"),
      credentials: anonymous ? "omit" : "same-origin",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch (error) {
    // A cancelled request is not a network failure; callers that cancel expect the AbortError.
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError("NETWORK_ERROR", 0);
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    // Not JSON, for example a proxy's HTML error page.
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
  // Session responses carry the token for the next writes; keep it whenever one is present.
  if (data && typeof data === "object" && Object.hasOwn(data, "csrf")) {
    setCsrfToken((data as { csrf: string | null }).csrf);
  }
  return data as T;
}
