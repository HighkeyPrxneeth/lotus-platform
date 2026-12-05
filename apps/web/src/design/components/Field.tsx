// A form field: label, the control, an error message and a hint. The control inside (Input, Select,
// Textarea) is linked to the label and messages automatically, through React context.
import { createContext, useContext, useId, type ReactNode } from "react";
import { CircleAlert } from "lucide-react";
import { cn } from "../cn";

/** What a Field passes down to the control inside it. */
interface FieldContextValue {
  id: string;
  describedBy: string | undefined;
  invalid: boolean;
  required: boolean;
}

const FieldContext = createContext<FieldContextValue | null>(null);

/** Controls inside a <Field> pick up its id, description and validity automatically. */
export function useFieldControl() {
  return useContext(FieldContext);
}

export interface FieldProps {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  /** Content shown at the end of the label row, such as a "Forgot?" link. */
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** A labeled form field. Shows the error (if any) above the hint, both linked to the control. */
export function Field({
  label,
  hint,
  error,
  required = false,
  aside,
  className,
  children,
}: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  // aria-describedby lists the ids of the error and hint, so screen readers read them with the
  // control. With neither, the attribute is left off.
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;
  return (
    <FieldContext.Provider value={{ id, describedBy, invalid: Boolean(error), required }}>
      <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
        <div className="flex items-baseline justify-between gap-2">
          <label htmlFor={id} className="text-sm font-medium text-fg">
            {label}
            {required && (
              <span className="ml-0.5 text-fg-subtle" aria-hidden>
                *
              </span>
            )}
          </label>
          {aside && <div className="text-sm">{aside}</div>}
        </div>
        {children}
        {error ? (
          <p
            id={errorId}
            className="flex items-start gap-1.5 text-sm text-danger-text"
            role="alert"
          >
            <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
            <span>{error}</span>
          </p>
        ) : null}
        {hint && (
          <p id={hintId} className="text-sm text-fg-subtle">
            {hint}
          </p>
        )}
      </div>
    </FieldContext.Provider>
  );
}
