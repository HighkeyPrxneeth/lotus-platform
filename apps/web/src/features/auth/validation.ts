export const MIN_PASSWORD = 12;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function emailError(value: string): string | undefined {
  if (!value.trim()) return "Enter your email.";
  if (!EMAIL.test(value.trim())) return "Enter a valid email, like name@pharmacy.org.";
  return undefined;
}

export function newPasswordError(value: string): string | undefined {
  if (!value) return "Choose a password.";
  if (value.length < MIN_PASSWORD)
    return `Use at least ${MIN_PASSWORD} characters (${value.length} so far).`;
  if (value.length > 200) return "Use at most 200 characters.";
  return undefined;
}

export type FieldErrors<Field extends string> = Partial<Record<Field, string>>;

export const hasErrors = (errors: Record<string, string | undefined>) =>
  Object.values(errors).some(Boolean);

/** Only console paths in this app are accepted as a post-sign-in destination. */
export function safeNext(next: string | null): string {
  return next && /^\/console(\/|$)/.test(next) ? next : "/console";
}
