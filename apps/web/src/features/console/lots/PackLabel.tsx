// The pack QR code in a lot's detail sheet, with a button to print it as a label. The code links
// to the public verification page for this product and lot.
import { Printer, ExternalLink } from "lucide-react";
import { createPortal } from "react-dom";
import { Button, Callout, QRCode, buttonClasses } from "@/design";
import type { Lot } from "@/lib/api/types";
import { formatDate } from "@/lib/format";
import { packLink } from "@/lib/console/pack-code";
import "./print.css";

/**
 * The printed label. Text and spacing are in millimeters and points so it prints at the same size
 * anywhere; the QR code is sized in pixels.
 */
function LabelBody({ lot, link }: { lot: Lot; link: string }) {
  return (
    <div className="mx-auto w-[100mm] rounded border border-black p-[5mm] text-black">
      <div className="flex items-start gap-[4mm]">
        <QRCode value={link} size={132} label={`Pack code for lot ${lot.lotNumber}`} />
        <div className="min-w-0 pt-[2mm] text-[10pt] leading-snug">
          <div className="text-[12pt] font-semibold">{lot.name}</div>
          <div>
            {lot.namespace} {lot.code}
          </div>
          <div>Lot {lot.lotNumber}</div>
          <div>Expires {formatDate(lot.expiry)}</div>
          <div className="mt-[2mm] text-[8pt]">Scan to verify this lot publicly.</div>
        </div>
      </div>
    </div>
  );
}

/** The pack QR. It opens public verification for this exact product and lot. */
export function PackLabel({ lot }: { lot: Lot }) {
  const link = packLink({ code: lot.code, lotNumber: lot.lotNumber, namespace: lot.namespace });
  return (
    <div className="grid gap-3">
      <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-surface-2/40 p-4 sm:flex-row sm:items-start">
        <QRCode value={link} size={132} label={`Pack code for lot ${lot.lotNumber}`} />
        <div className="grid min-w-0 flex-1 gap-2">
          <p className="text-base text-fg-muted">
            Anyone can scan this to check the lot’s registration, custody and recall status.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              leadingIcon={<Printer aria-hidden />}
              onClick={() => window.print()}
            >
              Print label
            </Button>
            <a
              href={link}
              target="_blank"
              rel="noreferrer"
              className={buttonClasses("ghost", "sm")}
            >
              <ExternalLink aria-hidden />
              Open public page
            </a>
          </div>
        </div>
      </div>
      <Callout tone="neutral">
        The code identifies a registered lot. On its own it can’t prove a physical pack is genuine.
      </Callout>
      {/* A print-only copy of the label, placed directly under <body> so print.css can hide
          everything else on the page while printing. */}
      {createPortal(
        <div data-print-label className="hidden print:block">
          <LabelBody lot={lot} link={link} />
        </div>,
        document.body,
      )}
    </div>
  );
}
