// A square button that shows only an icon. Its label is read by screen readers and shown as a
// tooltip, so the purpose is never hidden.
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
  ref?: Ref<HTMLButtonElement>;
}

// The medium size grows to 44px on phones, the smallest comfortable tap target.
const sizes = { sm: "size-8", md: "size-9 max-sm:size-11", lg: "size-11" };
const variants = {
  ghost: "text-fg-muted hover:bg-surface-2 hover:text-fg",
  secondary: "border border-border-strong bg-surface text-fg shadow-xs hover:bg-surface-2",
};

/** An icon-only button with a tooltip. While loading it shows a spinner and cannot be pressed. */
export function IconButton({
  label,
  icon,
  size = "md",
  variant = "ghost",
  loading,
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
  return <Tooltip content={label}>{button}</Tooltip>;
}
