/**
 * The "Move to quarantine" dialog on the Inventory screen (manufacturer, distributor, pharmacy).
 * Quarantined units are held aside: they can't be shipped or dispensed, only returned or written
 * off.
 */
import { ShieldOff } from "lucide-react";
import { useState } from "react";
import { Button, Callout, Dialog, DialogClose, DialogContent, toast } from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useCommand } from "@/lib/api/queries";
import { quantityError, toUnits, type HeldLot } from "@/lib/console/supply";
import { LotCell } from "../supply/LotCell";
import { QuantityField } from "../supply/fields";

/** Kept separate so its quantity state starts fresh each time the dialog opens. */
function QuarantineBody({ held, onClose }: { held: HeldLot; onClose: () => void }) {
  const command = useCommand();
  const [quantity, setQuantity] = useState("");
  const [attempted, setAttempted] = useState(false);
  const available = toUnits(held.stock.available);
  const error = quantityError(quantity, available);

  const commit = () => {
    setAttempted(true);
    if (error) return;
    command.mutate(
      { name: "quarantine", payload: { lotId: held.lot.id, quantity: quantity.trim() } },
      {
        onSuccess: () => {
          toast.success("Stock quarantined", {
            description: "These units can no longer be shipped or dispensed.",
          });
          onClose();
        },
      },
    );
  };

  return (
    <DialogContent
      size="sm"
      title="Move to quarantine"
      description="Quarantined units can’t be shipped or dispensed. They can only be returned or written off."
      footer={
        <>
          <DialogClose asChild>
            <Button variant="ghost">Cancel</Button>
          </DialogClose>
          <Button
            loading={command.isPending}
            leadingIcon={<ShieldOff aria-hidden />}
            onClick={commit}
          >
            {command.isPending ? "Committing…" : "Quarantine units"}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <LotCell lot={held.lot} />
        <QuantityField
          value={quantity}
          max={available}
          error={attempted ? error : undefined}
          onChange={setQuantity}
        />
        {command.error && <Callout tone="danger">{errorMessage(command.error)}</Callout>}
      </div>
    </DialogContent>
  );
}

export function QuarantineDialog({ held, onClose }: { held: HeldLot | null; onClose: () => void }) {
  return (
    <Dialog open={Boolean(held)} onOpenChange={(open) => !open && onClose()}>
      {held && <QuarantineBody held={held} onClose={onClose} />}
    </Dialog>
  );
}
