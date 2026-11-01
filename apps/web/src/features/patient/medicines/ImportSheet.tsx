import { useEffect, useRef, useState } from "react";
import { Callout, QrScanner, Sheet, Spinner, toast } from "@/design";
import { keptReceipt, readCredential, verifyReceipt } from "@/lib/patient/credentials";
import { matching } from "@/lib/patient/recalls";
import { saveVault } from "@/lib/patient/vault";
import { useRecallCheck } from "../recall-context";
import { PhoneSheet } from "../ui";
import { useT, useVault, useErrorText } from "../vault-context";

interface ImportSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A private prescription link the patient arrived through, imported without a further tap. */
  linked?: string | null;
}

/** One door for both credentials: the code itself says whether it's a permit or a receipt. */
export function ImportSheet({ open, onOpenChange, linked }: ImportSheetProps) {
  const t = useT();
  const errorText = useErrorText();
  const { transact } = useVault();
  const { feed, refresh, state } = useRecallCheck();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const accept = async (text: string) => {
    setBusy(true);
    setError(null);
    try {
      const credential = readCredential(text, feed?.network);
      if (credential.kind === "permit") {
        const { permit } = credential;
        await transact(async (wallet) => {
          if (wallet.permits.some((saved) => saved.id === permit.id))
            throw new Error(t("importDuplicatePermit"));
          const next = { ...wallet, permits: [...wallet.permits, permit] };
          await saveVault(next);
          return [next, undefined];
        });
        toast.success(t("importedPermit"));
      } else {
        const { receipt } = credential;
        // The freshest feed, because the fill may have been recorded moments ago.
        const latest = (await refresh()) ?? feed;
        if (!latest) throw new Error(t("importNeedFeed"));
        await verifyReceipt(receipt, latest);
        await transact(async (wallet) => {
          if (!matching(wallet, latest).some((leaf) => leaf.commitment === receipt.commitment))
            throw new Error(t("importNotMine"));
          const kept = wallet.receipts.filter((saved) => saved.id !== receipt.id);
          const next = { ...wallet, receipts: [...kept, keptReceipt(receipt)] };
          await saveVault(next);
          return [next, undefined];
        });
        toast.success(t("importedReceipt"));
      }
      onOpenChange(false);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  };

  // Waits for the first feed so a link from another network is refused, not silently kept.
  const started = useRef(false);
  useEffect(() => {
    if (!linked || started.current || state === "checking") return;
    started.current = true;
    void accept(linked);
  });

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setError(null);
        onOpenChange(next);
      }}
    >
      <PhoneSheet title={t("importTitle")} description={t("importBody")}>
        <div className="grid gap-3 p-4">
          <QrScanner
            onResult={accept}
            scanLabel={t("importScan")}
            pasteLabel={t("importPaste")}
            pastePlaceholder={t("importPlaceholder")}
            stopLabel={t("scanStop")}
            submitLabel={t("scanUse")}
            cameraErrorLabel={t("scanCameraError")}
            cameraHttpsLabel={t("scanCameraHttps")}
            cameraBlockedLabel={t("scanCameraBlocked")}
          />
          {busy && (
            <p className="flex items-center gap-2 text-base text-fg-muted" role="status">
              <Spinner /> {t("importChecking")}
            </p>
          )}
          {error && <Callout tone="danger">{error}</Callout>}
        </div>
      </PhoneSheet>
    </Sheet>
  );
}
