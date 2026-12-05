/**
 * Confirms revoking a staff member's access. They are signed out at once and can't sign in again;
 * their past ledger records stay.
 */
import { Button, Callout, Dialog, DialogContent, toast } from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useCommand } from "@/lib/api/queries";
import type { Actor } from "@/lib/api/types";

export function RevokeDialog({ actor, onClose }: { actor: Actor | null; onClose: () => void }) {
  const command = useCommand();

  const revoke = () => {
    if (!actor) return;
    command.mutate(
      { name: "revokeActor", payload: { id: actor.id } },
      {
        onSuccess: () => {
          toast.success(`${actor.name}’s access was revoked`);
          onClose();
        },
      },
    );
  };

  return (
    <Dialog open={Boolean(actor)} onOpenChange={(open) => !open && onClose()}>
      {actor && (
        <DialogContent
          size="sm"
          title={`Revoke ${actor.name}’s access?`}
          description="They’re signed out at once and can’t sign in again. Their past ledger records stay."
          footer={
            <>
              <Button variant="ghost" onClick={onClose}>
                Keep access
              </Button>
              <Button variant="danger" loading={command.isPending} onClick={revoke}>
                Revoke access
              </Button>
            </>
          }
        >
          {command.isError && (
            <Callout tone="danger" title="Access wasn’t revoked">
              {errorMessage(command.error)}
            </Callout>
          )}
        </DialogContent>
      )}
    </Dialog>
  );
}
