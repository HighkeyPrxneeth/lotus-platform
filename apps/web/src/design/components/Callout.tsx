// A tinted message box that sits in the flow of a page (errors, warnings, notes).
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../cn";

export interface CalloutProps {
  tone?: "info" | "success" | "warning" | "danger" | "neutral";
  title?: ReactNode;
  children?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}

const styles = {
  info: "border-info/30 bg-info-soft [&_.callout-icon]:text-info",
  success: "border-success/30 bg-success-soft [&_.callout-icon]:text-success",
  warning: "border-warning/30 bg-warning-soft [&_.callout-icon]:text-warning",
  danger: "border-danger/30 bg-danger-soft [&_.callout-icon]:text-danger",
  neutral: "border-border bg-surface-2 [&_.callout-icon]:text-fg-subtle",
};

const icons = {
  info: <Info aria-hidden />,
  success: <CircleCheck aria-hidden />,
  warning: <TriangleAlert aria-hidden />,
  danger: <CircleAlert aria-hidden />,
  neutral: <Info aria-hidden />,
};

/** An inline message inside a page or form: API errors, notices, privacy explanations. */
export function Callout({ tone = "info", title, children, icon, action, className }: CalloutProps) {
  return (
    <div
      // Screen readers announce an "alert" at once; a "status" is read when they are free.
      role={tone === "danger" ? "alert" : "status"}
      className={cn("flex gap-3 rounded-lg border px-3.5 py-3 text-base", styles[tone], className)}
    >
      <span className="callout-icon mt-0.5 shrink-0 [&_svg]:size-4">{icon ?? icons[tone]}</span>
      <div className="min-w-0 flex-1">
        {title && <div className="font-medium text-fg">{title}</div>}
        {children && <div className={cn("text-fg-muted", title && "mt-0.5")}>{children}</div>}
      </div>
      {action && <div className="shrink-0 self-center">{action}</div>}
    </div>
  );
}
