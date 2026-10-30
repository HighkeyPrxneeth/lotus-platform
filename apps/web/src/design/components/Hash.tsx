import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "../cn";
import { Tooltip } from "./Tooltip";

/** Shortens long identifiers in the middle so both ends stay recognizable: 0x8f3a…b21c. */
export function middleTruncate(value: string, head = 6, tail = 4): string {
  if (value.length <= head + tail + 1) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    // Clipboard API is unavailable on insecure origins and some embedded browsers.
    try {
      const area = document.createElement("textarea");
      area.value = value;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.append(area);
      area.select();
      const copied = document.execCommand("copy");
      area.remove();
      return copied;
    } catch {
      return false;
    }
  }
}

export interface HashProps {
  value: string;
  /** What the value is, for screen readers and the tooltip: "Transaction", "Lot id"… */
  label?: string;
  head?: number;
  tail?: number;
  /** Show the full value instead of truncating (it still wraps and copies). */
  full?: boolean;
  className?: string;
}

/**
 * Monospace identifier: hashes, tx ids, lot ids and commitments. Click to copy; the tooltip
 * shows the full value, then confirms the copy.
 */
export function Hash({ value, label = "Value", head = 6, tail = 4, full, className }: HashProps) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 1600);
    return () => clearTimeout(timer);
  }, [state]);

  const tooltip =
    state === "copied" ? (
      `${label} copied`
    ) : state === "failed" ? (
      "Copy failed. Select the text instead."
    ) : (
      <span className="block">
        <span className="block text-fg-subtle">{label} · click to copy</span>
        <span className="block font-mono break-all text-fg">{value}</span>
      </span>
    );

  return (
    <Tooltip content={tooltip} open={open || state !== "idle"} onOpenChange={setOpen}>
      <button
        type="button"
        onClick={async (event) => {
          event.stopPropagation();
          setState((await copyText(value)) ? "copied" : "failed");
        }}
        aria-label={`Copy ${label.toLowerCase()} ${value}`}
        className={cn(
          "group inline-flex max-w-full min-w-0 items-center gap-1 rounded-[5px] px-1 -mx-1 font-mono text-[12.5px] text-fg",
          "transition-colors duration-150 ease-out hover:bg-surface-2",
          className,
        )}
      >
        <span className={cn("min-w-0", full ? "break-all text-left" : "truncate")}>
          {full ? value : middleTruncate(value, head, tail)}
        </span>
        {state === "copied" ? (
          <Check className="size-3 shrink-0 text-success" aria-hidden />
        ) : (
          <Copy
            className="size-3 shrink-0 text-fg-subtle opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
            aria-hidden
          />
        )}
      </button>
    </Tooltip>
  );
}
