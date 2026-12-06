// An on/off switch built on Radix UI, with an optional label and description beside it.
import * as RadixSwitch from "@radix-ui/react-switch";
import { useId, type ReactNode } from "react";
import { cn } from "../cn";

export interface SwitchProps {
  label?: ReactNode;
  description?: ReactNode;
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  name?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
  "aria-label"?: string;
}

/** An on/off switch. With a label it renders as a row: text on the left, switch on the right. */
export function Switch({ label, description, id, className, ...props }: SwitchProps) {
  // The label and description point at the switch by id, so it needs one even when none is given.
  const generated = useId();
  const controlId = id ?? generated;
  const control = (
    <RadixSwitch.Root
      id={controlId}
      aria-describedby={description ? `${controlId}-description` : undefined}
      className={cn(
        "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border border-transparent bg-border-strong",
        "transition-colors duration-150 ease-out data-[state=checked]:bg-accent",
        "disabled:cursor-not-allowed disabled:opacity-50",
        // With a label, className goes on the whole row instead (below).
        !label && className,
      )}
      {...props}
    >
      <RadixSwitch.Thumb
        className={cn(
          "block size-6 translate-x-0.5 rounded-full bg-white shadow-sm ring-1 ring-black/5",
          "transition-transform duration-150 ease-out data-[state=checked]:translate-x-[22px]",
        )}
      />
    </RadixSwitch.Root>
  );
  if (!label) return control;
  return (
    <div className={cn("flex items-start justify-between gap-4", className)}>
      <div className="grid gap-0.5">
        <label htmlFor={controlId} className="text-base text-fg">
          {label}
        </label>
        {description && (
          <p id={`${controlId}-description`} className="text-sm text-fg-subtle">
            {description}
          </p>
        )}
      </div>
      {control}
    </div>
  );
}
