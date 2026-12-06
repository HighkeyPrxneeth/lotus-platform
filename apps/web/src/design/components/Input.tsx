// A single-line text input. Inside a Field it picks up the field's id, hint, error and required
// flag.
import type { InputHTMLAttributes, ReactNode, Ref } from "react";
import { cn } from "../cn";
import { controlClasses, readOnlyClasses } from "./control";
import { useFieldControl } from "./Field";

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  size?: "md" | "lg";
  /** Monospace for codes, hashes and lot numbers. */
  mono?: boolean;
  leadingIcon?: ReactNode;
  invalid?: boolean;
  ref?: Ref<HTMLInputElement>;
}

/** Text input, optionally monospace or with an icon at the start. */
export function Input({
  size = "md",
  mono,
  leadingIcon,
  invalid,
  className,
  id,
  ref,
  ...props
}: InputProps) {
  // Props set directly on the input win over what the surrounding Field provides.
  const field = useFieldControl();
  const input = (
    <input
      {...props}
      ref={ref}
      id={id ?? field?.id}
      aria-describedby={props["aria-describedby"] ?? field?.describedBy}
      aria-invalid={invalid || field?.invalid || undefined}
      required={props.required ?? field?.required}
      className={cn(
        controlClasses,
        readOnlyClasses,
        size === "lg" ? "h-10 px-3" : "h-9 px-2.5",
        mono && "font-mono text-sm",
        leadingIcon && "pl-8",
        className,
      )}
    />
  );
  if (!leadingIcon) return input;
  return (
    <div className="relative min-w-0">
      <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-fg-subtle [&_svg]:size-4">
        {leadingIcon}
      </span>
      {input}
    </div>
  );
}
