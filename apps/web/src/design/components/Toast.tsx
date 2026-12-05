// Pop-up notifications in the corner of the screen, built on the Sonner library.
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import { Toaster as Sonner, toast as sonner } from "sonner";
import { haptic } from "../haptics";
import { useTheme } from "../theme";

type Toast = typeof sonner;

/**
 * Sonner's toast, with the matching haptic on success, warning and error. Object.assign starts from
 * a plain function that calls sonner, copies all of sonner's helpers onto it (info, promise,
 * dismiss and the rest), then replaces success, warning and error with versions that vibrate first.
 */
export const toast: Toast = Object.assign((...args: Parameters<Toast>) => sonner(...args), sonner, {
  success: ((...args) => {
    haptic("success");
    return sonner.success(...args);
  }) as Toast["success"],
  warning: ((...args) => {
    haptic("warning");
    return sonner.warning(...args);
  }) as Toast["warning"],
  error: ((...args) => {
    haptic("error");
    return sonner.error(...args);
  }) as Toast["error"],
});

/**
 * Transient confirmations and failures. Report success only after the ledger has committed;
 * use `toast.promise` for long operations so the pending state is honest.
 */
export function Toaster() {
  const { resolved } = useTheme();
  return (
    <Sonner
      theme={resolved}
      position="bottom-right"
      gap={8}
      icons={{
        success: <CircleCheck className="size-4 text-success" aria-hidden />,
        error: <CircleAlert className="size-4 text-danger" aria-hidden />,
        warning: <TriangleAlert className="size-4 text-warning" aria-hidden />,
        info: <Info className="size-4 text-info" aria-hidden />,
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "flex w-[calc(100vw-32px)] sm:w-[356px] items-start gap-2.5 rounded-xl border border-border bg-surface p-3.5 text-base text-fg shadow-popover font-sans",
          title: "font-medium",
          description: "mt-0.5 text-sm text-fg-muted",
          icon: "mt-0.5",
          actionButton:
            "ml-auto h-7 shrink-0 rounded-md bg-accent px-2.5 text-sm font-medium text-accent-fg",
          cancelButton:
            "ml-auto h-7 shrink-0 rounded-md px-2.5 text-sm text-fg-muted hover:bg-surface-2",
        },
      }}
    />
  );
}
