// Form checks shared by the staff sign-in, first-run setup and invitation pages. Each check returns
// the message to show under its field, or undefined when the value is fine.
export const MIN_PASSWORD_LENGTH = 12;

/** Some text, an @, some text, a dot, some text, and no spaces: catches typos, nothing stricter. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function emailError(value: string): string | undefined {
  if (!value.trim()) return "Enter your email.";
  if (!EMAIL_PATTERN.test(value.trim())) return "Enter a valid email, like name@pharmacy.org.";
  return undefined;
}

/** For a password being chosen (setup and invitations), not for signing in. */
export function newPasswordError(value: string): string | undefined {
  if (!value) return "Choose a password.";
  if (value.length < MIN_PASSWORD_LENGTH)
    return `Use at least ${MIN_PASSWORD_LENGTH} characters (${value.length} so far).`;
  if (value.length > 200) return "Use at most 200 characters.";
  return undefined;
}

export type FieldErrors<Field extends string> = Partial<Record<Field, string>>;

/** True when any field has a message. */
export const hasErrors = (errors: Record<string, string | undefined>) =>
  Object.values(errors).some(Boolean);

/**
 * Only console paths in this app are accepted as a post-sign-in destination, so a crafted ?next=
 * link cannot send someone elsewhere after they sign in. The pattern allows "/console" and any
 * path under "/console/".
 */
export function safeNext(next: string | null): string {
  return next && /^\/console(\/|$)/.test(next) ? next : "/console";
}
