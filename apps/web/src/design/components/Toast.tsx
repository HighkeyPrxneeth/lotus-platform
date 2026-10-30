import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import { Toaster as Sonner, toast } from "sonner";
import { useTheme } from "../theme";

export { toast };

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
            "flex w-[calc(100vw-32px)] sm:w-[356px] items-start gap-2.5 rounded-lg border border-border bg-surface p-3 text-base text-fg shadow-popover font-sans",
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
