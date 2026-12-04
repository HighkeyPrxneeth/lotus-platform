/** The error every business rule throws, and `fail`, the one-line way to check a rule. */

/**
 * A rule violation the caller can act on. `code` is stable for clients, `message` is plain language
 * and `status` is the HTTP status the API answers with.
 */
export class DomainError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/** Throws a DomainError unless `condition` holds. Doubles as a type guard for what follows. */
export function fail(
  condition: unknown,
  code: string,
  message: string,
  status?: number,
): asserts condition {
  if (!condition) throw new DomainError(code, message, status);
}
