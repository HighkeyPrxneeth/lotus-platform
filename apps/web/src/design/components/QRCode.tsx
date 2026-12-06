// Shows a QR code, with an optional button that enlarges it to fill the screen.
import { Maximize2 } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import type { ReactNode } from "react";
import { cn } from "../cn";
import { Button } from "./Button";
import { Dialog, DialogContent, DialogTrigger } from "./Dialog";

export interface QRCodeProps {
  value: string;
  /** Rendered pixel size of the code itself (the quiet zone is added around it). */
  size?: number;
  /** Accessible description of what the code contains. */
  label: string;
  caption?: ReactNode;
  /** Adds a button that fills the screen with the code, for a camera across a counter. */
  enlargeLabel?: string;
  className?: string;
}

/**
 * Displays a QR code. Always dark modules on a white tile, in both themes, because many scanners
 * cannot read inverted codes.
 */
export function QRCode({
  value,
  size = 200,
  label,
  caption,
  enlargeLabel,
  className,
}: QRCodeProps) {
  return (
    <figure className={cn("inline-flex flex-col items-center gap-3", className)}>
      <div className="rounded-xl border border-border bg-white p-4 shadow-xs">
        <QRCodeSVG
          value={value}
          size={size}
          // Error correction level M: the code still scans with about 15% of it damaged or glared.
          level="M"
          bgColor="#ffffff"
          fgColor="#0b1018"
          role="img"
          aria-label={label}
          className="block h-auto max-w-full"
        />
      </div>
      {caption && <figcaption className="text-center text-sm text-fg-muted">{caption}</figcaption>}
      {enlargeLabel && (
        <Dialog>
          <DialogTrigger asChild>
            <Button size="sm" variant="secondary" leadingIcon={<Maximize2 aria-hidden />}>
              {enlargeLabel}
            </Button>
          </DialogTrigger>
          <DialogContent
            size="lg"
            title={label}
            className="top-[3dvh] max-h-[94dvh] w-[calc(100vw-12px)]"
          >
            <div className="-mx-4 rounded-xl bg-white p-3">
              <QRCodeSVG
                value={value}
                size={640}
                level="M"
                bgColor="#ffffff"
                fgColor="#0b1018"
                role="img"
                aria-label={label}
                className="mx-auto block h-auto max-h-[74dvh] w-full"
              />
            </div>
          </DialogContent>
        </Dialog>
      )}
    </figure>
  );
}
