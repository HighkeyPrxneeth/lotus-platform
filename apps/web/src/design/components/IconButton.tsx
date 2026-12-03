import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { cn } from "../cn";
import { Spinner } from "./Spinner";
import { Tooltip } from "./Tooltip";

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  /** Accessible name, also shown as the tooltip. */
  label: string;
  icon: ReactNode;
  size?: "sm" | "md" | "lg";
  variant?: "ghost" | "secondary";
  loading?: boolean;
  /** Set false when the label is visible elsewhere and a tooltip would be noise. */
  tooltip?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

const sizes = { sm: "size-8", md: "size-9 max-sm:size-11", lg: "size-11" };
const variants = {
  ghost: "text-fg-muted hover:bg-surface-2 hover:text-fg",
  secondary: "border border-border-strong bg-surface text-fg shadow-xs hover:bg-surface-2",
};

export function IconButton({
  label,
  icon,
  size = "md",
  variant = "ghost",
  loading,
  tooltip = true,
  className,
  disabled,
  type = "button",
  ref,
  ...props
}: IconButtonProps) {
  const button = (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      disabled={disabled || loading}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md transition-colors duration-150 ease-out",
        "disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4",
        sizes[size],
        variants[variant],
        className,
      )}
      {...props}
    >
      {loading ? <Spinner /> : icon}
    </button>
  );
  return tooltip ? <Tooltip content={label}>{button}</Tooltip> : button;
}
