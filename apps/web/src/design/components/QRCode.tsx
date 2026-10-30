import { QRCodeSVG } from "qrcode.react";
import type { ReactNode } from "react";
import { cn } from "../cn";

export interface QRCodeProps {
  value: string;
  /** Rendered pixel size of the code itself (the quiet zone is added around it). */
  size?: number;
  /** Accessible description of what the code contains. */
  label: string;
  caption?: ReactNode;
  className?: string;
}

/**
 * Displays a QR code. Always dark modules on a white tile, in both themes, because many scanners
 * cannot read inverted codes.
 */
export function QRCode({ value, size = 200, label, caption, className }: QRCodeProps) {
  return (
    <figure className={cn("inline-flex flex-col items-center gap-3", className)}>
      <div className="rounded-xl border border-border bg-white p-4 shadow-xs">
        <QRCodeSVG
          value={value}
          size={size}
          level="M"
          bgColor="#ffffff"
          fgColor="#0b1018"
          role="img"
          aria-label={label}
          className="block h-auto max-w-full"
        />
      </div>
      {caption && <figcaption className="text-center text-sm text-fg-muted">{caption}</figcaption>}
    </figure>
  );
}
