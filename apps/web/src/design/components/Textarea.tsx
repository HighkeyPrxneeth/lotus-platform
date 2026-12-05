// A multi-line text box with the same look as Input; inside a Field it picks up the label and
// error.
import type { Ref, TextareaHTMLAttributes } from "react";
import { cn } from "../cn";
import { controlClasses, readOnlyClasses } from "./control";
import { useFieldControl } from "./Field";

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
  ref?: Ref<HTMLTextAreaElement>;
}

/** Multi-line text input. Defaults to four rows and can be resized vertically. */
export function Textarea({ invalid, className, id, rows = 4, ref, ...props }: TextareaProps) {
  const field = useFieldControl();
  return (
    <textarea
      {...props}
      ref={ref}
      id={id ?? field?.id}
      rows={rows}
      aria-describedby={props["aria-describedby"] ?? field?.describedBy}
      aria-invalid={invalid || field?.invalid || undefined}
      required={props.required ?? field?.required}
      className={cn(
        controlClasses,
        readOnlyClasses,
        "resize-y px-2.5 py-2 leading-relaxed",
        className,
      )}
    />
  );
}
