/**
 * Shown at the pharmacy counter after a batch commits: one signed receipt at a time, with arrows
 * to page through them so each patient scans their own, and a download of them all.
 */
import { ChevronLeft, ChevronRight, Download, UserRoundCheck } from "lucide-react";
import { useState } from "react";
import { Button, Card, CardBody, CardHeader } from "@/design";
import type { SignedReceipt, Workspace } from "@/lib/api/types";
import { saveBlob } from "@/lib/download";
import { lotById } from "@/lib/console/supply";
import { ReceiptView } from "./ReceiptView";

export function BatchReceipts({
  workspace,
  receipts,
  onDone,
}: {
  workspace: Workspace;
  receipts: SignedReceipt[];
  onDone: () => void;
}) {
  const [index, setIndex] = useState(0);
  const receipt = receipts[index]!;
  const downloadAll = () =>
    saveBlob(
      new Blob([JSON.stringify(receipts, null, 2)], { type: "application/json" }),
      "lotus-batch-receipts.json",
    );
  return (
    <Card tone="success">
      <CardHeader
        title={`Batch committed: ${receipts.length} ${receipts.length === 1 ? "fill" : "fills"}`}
        description="Give each patient their own receipt."
        actions={
          <Button
            size="sm"
            variant="secondary"
            leadingIcon={<Download aria-hidden />}
            onClick={downloadAll}
          >
            Download all
          </Button>
        }
      />
      <CardBody className="grid gap-4">
        <ReceiptView receipt={receipt} lot={lotById(workspace, receipt.lotId)} />
        <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
          <div className="flex items-center gap-1">
            <Button
              size="sm"
              variant="ghost"
              aria-label="Previous receipt"
              disabled={index === 0}
              onClick={() => setIndex(index - 1)}
            >
              <ChevronLeft aria-hidden />
            </Button>
            <span className="text-sm text-fg-muted tabular-nums" aria-live="polite">
              Receipt {index + 1} of {receipts.length}
            </span>
            <Button
              size="sm"
              variant="ghost"
              aria-label="Next receipt"
              disabled={index === receipts.length - 1}
              onClick={() => setIndex(index + 1)}
            >
              <ChevronRight aria-hidden />
            </Button>
          </div>
          <Button leadingIcon={<UserRoundCheck aria-hidden />} onClick={onDone}>
            Done
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}
