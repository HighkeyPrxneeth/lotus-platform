// The "Add" sheet on the Medicines tab: scan or paste a prescription (a permit from the prescriber)
// or a pharmacy receipt, check it, and save it in the vault. Text is translated.
import { useEffect, useRef, useState } from "react";
import { Callout, QrScanner, Sheet, Spinner, toast } from "@/design";
import type { SignedReceipt } from "@/lib/api/types";
import { keptReceipt, readCredential, verifyReceipt } from "@/lib/patient/credentials";
import { matching } from "@/lib/patient/recalls";
import { saveVault, type VaultPermit } from "@/lib/patient/vault";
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
  const [failureText, setFailureText] = useState<string | null>(null);

  // The errors thrown below are plain Errors with text already translated, which useErrorText
  // shows as they are.
  const addPermit = async (permit: VaultPermit) => {
    await transact(async (wallet) => {
      if (wallet.permits.some((saved) => saved.id === permit.id))
        throw new Error(t("importDuplicatePermit"));
      const next = { ...wallet, permits: [...wallet.permits, permit] };
      await saveVault(next);
      return [next, undefined];
    });
    toast.success(t("importedPermit"));
  };

  /**
   * A receipt is kept only if the network signed it and it is for one of this patient's own fills
   * (its commitment matches one the vault can recompute). A receipt with the same id is replaced.
   */
  const addReceipt = async (receipt: SignedReceipt) => {
    // The freshest feed, because the fill may have been recorded moments ago.
    const latest = (await refresh()) ?? feed;
    if (!latest) throw new Error(t("importNeedFeed"));
    await verifyReceipt(receipt, latest);
    await transact(async (wallet) => {
      if (!matching(wallet, latest).some((leaf) => leaf.commitment === receipt.commitment))
        throw new Error(t("importNotMine"));
      const otherReceipts = wallet.receipts.filter((saved) => saved.id !== receipt.id);
      const next = { ...wallet, receipts: [...otherReceipts, keptReceipt(receipt)] };
      await saveVault(next);
      return [next, undefined];
    });
    toast.success(t("importedReceipt"));
  };

  const accept = async (text: string) => {
    setBusy(true);
    setFailureText(null);
    try {
      const credential = readCredential(text, feed?.network);
      if (credential.kind === "permit") await addPermit(credential.permit);
      else await addReceipt(credential.receipt);
      onOpenChange(false);
    } catch (failure) {
      setFailureText(errorText(failure));
    } finally {
      setBusy(false);
    }
  };

  // Waits for the first feed so a link from another network is refused, not silently kept. It
  // runs after every render until then, and the ref makes sure the link is imported only once.
  const linkImportStarted = useRef(false);
  useEffect(() => {
    if (!linked || linkImportStarted.current || state === "checking") return;
    linkImportStarted.current = true;
    void accept(linked);
  });

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setFailureText(null);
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
          {failureText && <Callout tone="danger">{failureText}</Callout>}
        </div>
      </PhoneSheet>
    </Sheet>
  );
}
