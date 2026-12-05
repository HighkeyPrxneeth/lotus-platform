// Error handling shared by every route: an error type that carries an HTTP status, a wrapper
// that sends async failures to the error handler, and the final JSON error responses.
import type { ErrorRequestHandler, NextFunction, Request, RequestHandler, Response } from "express";

/** An error with a stable code and HTTP status, rendered as `{error: {code, message}}`. */
export class HttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function sendError(res: Response, status: number, code: string, message: string) {
  res.status(status).json({ error: { code, message } });
}

/**
 * Lets route handlers be async. Express 4 does not watch the promise a handler returns, so
 * without this a rejected promise would never reach the error handler.
 */
export const asyncRoute =
  (handler: (req: Request, res: Response) => unknown): RequestHandler =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(handler(req, res)).catch(next);
  };

export const apiNotFound: RequestHandler = (_req, res) =>
  sendError(res, 404, "NOT_FOUND", "Endpoint not found.");

/**
 * Domain and HTTP errors (and the body parser's errors) carry their own status and code. An error
 * with no status is a server fault, such as a database error: it becomes a 500. Every server-side
 * failure gets a generic message, so configuration details, SQL and stack traces never reach the
 * client.
 */
export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  const hasStatus = Number.isInteger(error?.status);
  const status = hasStatus ? Number(error.status) : 500;
  const code = hasStatus ? error?.code || "REQUEST_FAILED" : "SERVER_ERROR";
  const message =
    status >= 500
      ? "The operation could not be completed. Check service configuration and retry safely."
      : String(error?.message ?? "Request failed.");
  // The details go to the server log instead, where an operator can find them.
  if (!hasStatus) console.error("LOTUS: request failed:", error);
  if (res.headersSent) {
    // Part of the response has already gone out, so no error body can follow: just end it.
    res.end();
    return;
  }
  sendError(res, status, code, message);
};
