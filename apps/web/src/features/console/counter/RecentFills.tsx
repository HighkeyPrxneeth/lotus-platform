/**
 * The pharmacy counter's "Recent fills" card: the last six fills, each able to show its receipt
 * again.
 */
import { ReceiptText } from "lucide-react";
import { useState } from "react";
import { Button, Card, CardBody, CardHeader, EmptyState } from "@/design";
import type { Workspace } from "@/lib/api/types";
import { formatDate, formatQuantity } from "@/lib/format";
import { lotById } from "@/lib/console/supply";
import { ReceiptDialog } from "./ReceiptView";

export function RecentFills({ workspace }: { workspace: Workspace }) {
  const [openReceiptId, setOpenReceiptId] = useState<string | null>(null);
  const fills = [...workspace.receipts]
    .sort((left, right) => right.at - left.at) // newest first
    .slice(0, 6);
  const openLotId = workspace.receipts.find((receipt) => receipt.id === openReceiptId)?.lotId;
  return (
    <Card>
      <CardHeader title="Recent fills" description="Reissue a receipt without dispensing twice." />
      <CardBody>
        {fills.length === 0 ? (
          <EmptyState
            bordered
            className="py-6"
            icon={<ReceiptText aria-hidden />}
            title="No fills yet"
            description="Each committed fill appears here with its receipt."
          />
        ) : (
          <ul className="-my-1 divide-y divide-border">
            {fills.map((fill) => (
              <li key={fill.id} className="flex items-center gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-base font-medium text-fg">
                    {lotById(workspace, fill.lotId)?.name ?? "Unknown lot"}
                  </div>
                  <div className="text-sm text-fg-subtle tabular-nums">
                    {formatQuantity(fill.quantity)} units · {formatDate(fill.at)}
                  </div>
                </div>
                <Button size="sm" variant="ghost" onClick={() => setOpenReceiptId(fill.id)}>
                  Receipt
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
      <ReceiptDialog
        receiptId={openReceiptId}
        lot={openLotId ? lotById(workspace, openLotId) : undefined}
        onClose={() => setOpenReceiptId(null)}
      />
    </Card>
  );
}
