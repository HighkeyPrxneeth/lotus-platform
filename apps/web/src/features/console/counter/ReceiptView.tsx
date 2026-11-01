import { Copy } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import {
  Button,
  Callout,
  Dialog,
  DialogContent,
  Hash,
  QRCode,
  Skeleton,
  copyText,
  toast,
} from "@/design";
import { errorMessage } from "@/lib/api/client";
import { getReceipt } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/queries";
import type { Lot, SignedReceipt } from "@/lib/api/types";
import { formatQuantity } from "@/lib/format";

const row = "flex items-baseline justify-between gap-4 py-1";

/** The signed receipt as the QR the patient imports into their vault. */
export function ReceiptView({ receipt, lot }: { receipt: SignedReceipt; lot?: Lot }) {
  const code = JSON.stringify(receipt);
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
      <QRCode
        value={code}
        size={232}
        label="Signed dispense receipt"
        caption="The patient scans this into their LOTUS app."
        enlargeLabel="Enlarge QR for scanning"
      />
      <div className="w-full min-w-0 flex-1">
        <dl className="divide-y divide-border text-base">
          <div className={row}>
            <dt className="text-fg-muted">Medicine</dt>
            <dd className="truncate text-right text-fg">{lot?.name ?? "Dispensed lot"}</dd>
          </div>
          <div className={row}>
            <dt className="text-fg-muted">Units</dt>
            <dd className="font-medium text-fg tabular-nums">{formatQuantity(receipt.quantity)}</dd>
          </div>
          <div className={row}>
            <dt className="text-fg-muted">Tree position</dt>
            <dd className="text-fg tabular-nums">
              {receipt.segment}:{receipt.leafIndex}
            </dd>
          </div>
          <div className={row}>
            <dt className="text-fg-muted">Commitment</dt>
            <dd className="shrink-0">
              <Hash value={receipt.commitment} label="Commitment" />
            </dd>
          </div>
          <div className={row}>
            <dt className="text-fg-muted">Lot root</dt>
            <dd className="shrink-0">
              <Hash value={receipt.root} label="Merkle root" />
            </dd>
          </div>
          <div className={row}>
            <dt className="text-fg-muted">Receipt</dt>
            <dd className="shrink-0">
              <Hash value={receipt.id} label="Receipt id" />
            </dd>
          </div>
        </dl>
        <Button
          size="sm"
          variant="secondary"
          className="mt-3"
          leadingIcon={<Copy aria-hidden />}
          onClick={async () => {
            if (await copyText(code)) toast.success("Receipt code copied");
            else toast.error("Couldn’t copy. Let the patient scan the code instead.");
          }}
        >
          Copy receipt code
        </Button>
      </div>
    </div>
  );
}

/** Reissues a committed receipt. Reading it changes nothing on the ledger. */
export function ReceiptDialog({
  receiptId,
  lot,
  onClose,
}: {
  receiptId: string | null;
  lot?: Lot;
  onClose: () => void;
}) {
  const receipt = useQuery({
    queryKey: queryKeys.receipt(receiptId ?? ""),
    queryFn: async () => (await getReceipt(receiptId!)).receipt,
    enabled: Boolean(receiptId),
  });
  return (
    <Dialog open={Boolean(receiptId)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        size="lg"
        title="Committed receipt"
        description="Reissued from the ledger. Stock and prescription balances are unchanged."
      >
        {receipt.data ? (
          <ReceiptView receipt={receipt.data} lot={lot} />
        ) : receipt.error ? (
          <Callout tone="danger">{errorMessage(receipt.error)}</Callout>
        ) : (
          <Skeleton className="h-56 w-full" />
        )}
      </DialogContent>
    </Dialog>
  );
}
