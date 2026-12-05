// Cards: bordered white panels that group related content, with optional header, body and footer.
import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "../cn";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Interactive cards lift their border on hover. */
  interactive?: boolean;
  tone?: "default" | "danger" | "warning" | "success" | "accent";
}

/** Border colors that flag a card's state, such as danger for a recalled lot. */
const tones = {
  default: "border-border",
  danger: "border-danger/40",
  warning: "border-warning/40",
  success: "border-success/40",
  accent: "border-accent/40",
};

/** A white surface on a 1px hairline with a soft shadow, 14px radius. Compose with CardHeader / CardBody / CardFooter. */
export function Card({ interactive, tone = "default", className, ...props }: CardProps) {
  return (
    <div
      className={cn(
        "min-w-0 rounded-lg border bg-surface shadow-sm",
        tones[tone],
        interactive &&
          "transition-[border-color,box-shadow] duration-150 ease-out hover:border-border-strong hover:shadow-popover",
        className,
      )}
      {...props}
    />
  );
}

export interface CardHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  icon?: ReactNode;
  className?: string;
}

/** The top of a card: optional icon, a title and description, and actions on the right. */
export function CardHeader({ title, description, actions, icon, className }: CardHeaderProps) {
  return (
    <div className={cn("flex items-start gap-3 px-5 pt-4 pb-3", className)}>
      {icon && (
        <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-surface-2 text-fg-muted [&_svg]:size-4">
          {icon}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <h3 className="text-lg font-semibold text-fg">{title}</h3>
        {description && <p className="mt-0.5 text-base text-fg-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

/** The padded main area of a card. */
export function CardBody({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("px-5 pb-5", className)} {...props} />;
}

/** A gray bar along the bottom of a card for its buttons. */
export function CardFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex items-center justify-end gap-2 border-t border-border bg-surface-2/50 px-5 py-3 rounded-b-lg",
        className,
      )}
      {...props}
    />
  );
}
