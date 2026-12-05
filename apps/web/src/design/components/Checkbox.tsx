// A checkbox built on Radix UI, with an optional label and description beside it.
import * as RadixCheckbox from "@radix-ui/react-checkbox";
import { Check, Minus } from "lucide-react";
import { useId, type ReactNode } from "react";
import { cn } from "../cn";

export interface CheckboxProps {
  label?: ReactNode;
  description?: ReactNode;
  checked?: boolean | "indeterminate";
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  name?: string;
  value?: string;
  disabled?: boolean;
  required?: boolean;
  id?: string;
  className?: string;
  "aria-label"?: string;
}

/**
 * A checkbox. "indeterminate" shows a dash, for a box that stands for a partly selected list.
 * onCheckedChange always reports a plain true or false.
 */
export function Checkbox({
  label,
  description,
  onCheckedChange,
  id,
  className,
  ...props
}: CheckboxProps) {
  // The label and description point at the box by id, so it needs one even when none is given.
  const generated = useId();
  const controlId = id ?? generated;
  const box = (
    <RadixCheckbox.Root
      id={controlId}
      onCheckedChange={(state) => onCheckedChange?.(state === true)}
      aria-describedby={description ? `${controlId}-description` : undefined}
      className={cn(
        "peer mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-border-strong bg-surface shadow-xs",
        "transition-colors duration-150 ease-out hover:border-fg-subtle",
        "data-[state=checked]:border-accent data-[state=checked]:bg-accent data-[state=checked]:text-accent-fg",
        "data-[state=indeterminate]:border-accent data-[state=indeterminate]:bg-accent data-[state=indeterminate]:text-accent-fg",
        "disabled:cursor-not-allowed disabled:opacity-50",
        // With a label, className goes on the whole row instead (below).
        !label && className,
      )}
      {...props}
    >
      <RadixCheckbox.Indicator>
        {props.checked === "indeterminate" ? (
          <Minus className="size-3" strokeWidth={3} aria-hidden />
        ) : (
          <Check className="size-3" strokeWidth={3} aria-hidden />
        )}
      </RadixCheckbox.Indicator>
    </RadixCheckbox.Root>
  );
  if (!label) return box;
  return (
    <div className={cn("flex items-start gap-2.5", className)}>
      {box}
      <div className="grid gap-0.5">
        <label htmlFor={controlId} className="text-base text-fg peer-disabled:opacity-50">
          {label}
        </label>
        {description && (
          <p id={`${controlId}-description`} className="text-sm text-fg-subtle">
            {description}
          </p>
        )}
      </div>
    </div>
  );
}
