/**
 * Shared look for text-like controls (Input, Textarea, Select trigger). Phones get 16px text so
 * iOS Safari does not zoom the page when a control gains focus. An invalid control (aria-invalid,
 * set by Field when it has an error) gets a red border and focus ring.
 */
export const controlClasses =
  "w-full min-w-0 rounded-md border border-border-strong bg-surface text-fg shadow-xs " +
  "placeholder:text-fg-subtle transition-[border-color,box-shadow] duration-150 ease-out " +
  "hover:border-fg-subtle/60 focus-visible:outline-none focus-visible:border-accent " +
  "focus-visible:shadow-[0_0_0_3px_var(--ring-soft)] " +
  "aria-[invalid=true]:border-danger aria-[invalid=true]:focus-visible:shadow-[0_0_0_3px_var(--danger-soft)] " +
  "disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-fg-subtle " +
  "max-sm:text-lg text-base";

/** Read-only styling for text fields only; buttons (the Select trigger) also match :read-only. */
export const readOnlyClasses =
  "read-only:bg-surface-2 read-only:focus-visible:border-border-strong read-only:focus-visible:shadow-none";
