// A drop-down list for choosing one option, built on Radix UI. Inside a Field it picks up the
// field's label, hint, error and required flag.
import * as RadixSelect from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../cn";
import { controlClasses } from "./control";
import { useFieldControl } from "./Field";

export interface SelectOption {
  value: string;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}

export interface SelectProps {
  options: SelectOption[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  /** With a name, the value is submitted with the surrounding <form> like a native select. */
  name?: string;
  required?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  id?: string;
  className?: string;
  "aria-label"?: string;
}

/** A select box. Each option can have a second line of description under its label. */
export function Select({
  options,
  value,
  defaultValue,
  onValueChange,
  placeholder = "Select…",
  name,
  required,
  disabled,
  invalid,
  id,
  className,
  "aria-label": ariaLabel,
}: SelectProps) {
  const field = useFieldControl();
  return (
    <RadixSelect.Root
      value={value}
      defaultValue={defaultValue}
      onValueChange={onValueChange}
      name={name}
      required={required ?? field?.required}
      disabled={disabled}
    >
      <RadixSelect.Trigger
        id={id ?? field?.id}
        aria-label={ariaLabel}
        aria-describedby={field?.describedBy}
        aria-invalid={invalid || field?.invalid || undefined}
        className={cn(
          controlClasses,
          "flex h-9 items-center justify-between gap-2 px-2.5 text-left",
          "data-[placeholder]:text-fg-subtle [&>span]:truncate",
          className,
        )}
      >
        <RadixSelect.Value placeholder={placeholder} />
        <RadixSelect.Icon className="shrink-0 text-fg-subtle">
          <ChevronDown className="size-4" aria-hidden />
        </RadixSelect.Icon>
      </RadixSelect.Trigger>
      <RadixSelect.Portal>
        <RadixSelect.Content
          position="popper"
          sideOffset={4}
          collisionPadding={8}
          // Radix provides these CSS variables: the list is never taller than the space left on
          // screen, and never narrower than the box that opened it.
          className={cn(
            "z-50 max-h-(--radix-select-content-available-height) min-w-(--radix-select-trigger-width)",
            "overflow-hidden rounded-lg border border-border bg-surface shadow-popover animate-pop-in",
          )}
        >
          <RadixSelect.Viewport className="p-1">
            {options.map((option) => (
              <RadixSelect.Item
                key={option.value}
                value={option.value}
                disabled={option.disabled}
                className={cn(
                  "relative flex cursor-default select-none flex-col rounded-md py-1.5 pl-2 pr-8 text-base text-fg outline-none",
                  "data-[highlighted]:bg-surface-2 data-[disabled]:opacity-50",
                )}
              >
                <RadixSelect.ItemText>{option.label}</RadixSelect.ItemText>
                {option.description && (
                  <span className="text-sm text-fg-subtle">{option.description}</span>
                )}
                <RadixSelect.ItemIndicator className="absolute right-2 top-2 text-accent-text">
                  <Check className="size-4" aria-hidden />
                </RadixSelect.ItemIndicator>
              </RadixSelect.Item>
            ))}
          </RadixSelect.Viewport>
        </RadixSelect.Content>
      </RadixSelect.Portal>
    </RadixSelect.Root>
  );
}
