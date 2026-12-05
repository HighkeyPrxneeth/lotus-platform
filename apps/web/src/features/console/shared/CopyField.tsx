/** A read-only box with a copy button, for links and codes staff must pass on to someone. */
import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, copyText, toast } from "@/design";

interface CopyFieldProps {
  /** Accessible name of the value, such as "Invitation link". */
  label: string;
  value: string;
  buttonLabel?: string;
}

/** A long private value the user must pass on: readable, selectable and one click to copy. */
export function CopyField({ label, value, buttonLabel = "Copy" }: CopyFieldProps) {
  const [copied, setCopied] = useState(false);

  // The button says "Copied" for a moment, then goes back to its label.
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);

  const copyValue = async () => {
    if (await copyText(value)) setCopied(true);
    else toast.error("Couldn’t copy. Select the text and copy it yourself.");
  };

  return (
    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
      <textarea
        readOnly
        rows={3}
        aria-label={label}
        value={value}
        onFocus={(event) => event.currentTarget.select()}
        className="min-w-0 resize-none rounded-md border border-border bg-surface-2 px-2.5 py-2 font-mono text-[12.5px] leading-relaxed break-all text-fg"
      />
      <Button
        variant="secondary"
        onClick={copyValue}
        leadingIcon={copied ? <Check aria-hidden /> : <Copy aria-hidden />}
      >
        {copied ? "Copied" : buttonLabel}
      </Button>
    </div>
  );
}
